import { execFileSync } from "node:child_process";
import { repoPath } from "../check/github.js";
import { git } from "../git.js";
import { freePlan } from "../github.js";
import { offerExtras } from "./extras.js";
import { choose } from "./prompt.js";
import {
  addWebsite,
  offerSettings,
  startDeploy,
  turnOnPages,
} from "./settings.js";

export function runProgram(program, options, root) {
  return execFileSync(program, options, { cwd: root, stdio: "pipe" });
}

function attempt(run, [program, ...options], root, advice) {
  try {
    run(program, options, root);
  } catch (error) {
    const said = String(error.stderr ?? "").trim() || error.message;
    throw new Error(`${said}\n${advice}`);
  }
}

function read(root, ...options) {
  try {
    return git("-C", root, ...options).trim();
  } catch {
    return "";
  }
}

function commitAll(root, run) {
  if (read(root, "rev-parse", "--verify", "HEAD")) return;
  attempt(run, ["git", "add", "--all"], root, "Fix that, then run this again.");
  attempt(
    run,
    ["git", "commit", "--quiet", "-m", "Start with Pebble"],
    root,
    "Git couldn't save the files. Fix that, then run this again.",
  );
}

async function createRepo(root, name, { github, prompt, run }) {
  const { body: user, reason } = await github("user");
  if (reason) throw new Error(`${reason}.`);
  const owner =
    (await prompt.ask(
      `Which GitHub account or organization should own it? [${user.login}]`,
    )) || user.login;
  if (!/^[A-Za-z0-9-]+$/.test(owner)) {
    throw new Error(`"${owner}" can't be a GitHub account's name.`);
  }
  prompt.say(
    "\nAnyone can read a public repo. On GitHub's free plan, a private one can't have a live site, or a rule that protects its main branch.",
  );
  const kind = await choose(prompt, "Public or private?", [
    "public",
    "private",
  ]);
  prompt.say(
    "\nGitHub Pages puts your app online for free. The address is public, even if the repo is private.",
  );
  const wantsPages = await prompt.confirm("Turn on GitHub Pages?");
  const question = `\nMake the ${kind} repo ${owner}/${name} and push your files to it?`;
  if (!(await prompt.confirm(question))) return undefined;

  commitAll(root, run);
  attempt(
    run,
    ["gh", "repo", "create", `${owner}/${name}`, `--${kind}`, "--source=."],
    root,
    "GitHub didn't make the repo. Fix that, then run this again.",
  );
  return { wantsPages };
}

function push(root, run) {
  attempt(
    run,
    ["git", "push", "--quiet", "--set-upstream", "origin", "main"],
    root,
    "The repo is there, but the files aren't in it yet. If GitHub refused the workflows, run gh auth refresh --scopes workflow. Then run this again.",
  );
}

async function offerWebsite({ github, prompt }, repo) {
  const { body } = await github(repo);
  if (!body?.has_pages || body.homepage) return;
  const question = "\nAdd your site's address to the repo's page on GitHub?";
  if (!(await prompt.confirm(question))) return;
  try {
    await addWebsite({ github, repo: `repos/${body.full_name}` });
  } catch ({ message }) {
    prompt.say(`The address wasn't added. ${message}.`);
  }
}

async function offerPages(repo, wantsPages, { github, prompt }) {
  const { body, reason } = await github(repo);
  if (reason) throw new Error(`${reason}.`);
  if (body.has_pages || wantsPages === false) return;
  const wants =
    wantsPages ??
    (await prompt.confirm(
      "\nGitHub Pages puts your app online for free, where anyone can see it. Turn it on?",
    ));
  if (!wants) return;
  const target = { github, repo: `repos/${body.full_name}` };
  try {
    await turnOnPages(target);
  } catch ({ message }) {
    const fix = "\nIn Settings > Pages, set the source to GitHub Actions.";
    prompt.say(
      `GitHub Pages didn't turn on. ${message}.${message === freePlan ? "" : fix}`,
    );
    return;
  }
  try {
    await startDeploy(target);
    prompt.say("GitHub Pages is on. Your app will be live in a few minutes.");
  } catch {
    prompt.say("GitHub Pages is on. Your app goes live after the next merge.");
  }
}

export async function publish(root, name, tools, changed = []) {
  const { prompt } = tools;
  // So gh finds this repo
  process.chdir(root);
  let created = {};
  if (!read(root, "remote", "get-url", "origin")) {
    if (!(await prompt.confirm("\nPut it on GitHub too?"))) return;
    created = await createRepo(root, name, tools);
    if (!created) return;
  }
  const repo = repoPath(root);
  const branches = await tools.github(`${repo}/branches?per_page=1`);
  if (branches.reason) throw new Error(`${branches.reason}.`);
  if (!branches.body.length) push(root, tools.run);
  await offerPages(repo, created.wantsPages, tools);
  await offerWebsite(tools, repo);
  await offerSettings(root, repo, tools);
  const needsPr = await offerExtras(root, repo, changed, tools);
  prompt.say(
    needsPr
      ? "\nPebble is finished. The steps above are the only ones left."
      : "\nThat's everything. Change something, open a PR and merge it.",
  );
}
