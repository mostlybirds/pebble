import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { ownersFiles } from "../check/owners.js";
import { findRepo, git } from "../git.js";
import { callGitHub } from "../github.js";
import { settingsFile } from "../rules/rules.js";
import { readReview } from "./extras.js";
import { readApp, readKit } from "./files.js";
import { openPrompt } from "./prompt.js";
import { publish, runProgram } from "./publish.js";
import { updateFiles, writeAll } from "./write.js";

const usableName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const userOrTeam = /^[\w-]+(?:\/[\w.-]+)?$/;

// Which Pebble commit to pin
async function readPin(github, version) {
  if (process.env.PEBBLE_COMMIT) return process.env.PEBBLE_COMMIT;
  const isReleased = version !== "0.0.0";
  const ref = isReleased ? `v${version}` : "main";
  const { body } = await github(`repos/mostlybirds/pebble/commits/${ref}`);
  return body && (isReleased ? `${body.sha} # ${ref}` : body.sha);
}

async function askOwner(prompt, login) {
  const answer = await prompt.ask(
    `Who should approve changes? Use a GitHub username, or a team like my-org/my-team, with write access to the repo: [${login}]`,
  );
  const owner = answer.replace(/^@/, "") || login;
  if (owner !== login && !userOrTeam.test(owner)) {
    throw new Error(`"${answer}" can't be a GitHub user or team.`);
  }
  return owner;
}

async function readValues(name, { github, version, prompt }, hasOwner) {
  const user = await github("user");
  if (!user.body) throw new Error(`${user.reason}.`);
  const pebble = await readPin(github, version);
  if (!pebble) {
    throw new Error(
      "GitHub didn't say which version of Pebble to use. Run this again in a few minutes.",
    );
  }
  const { login } = user.body;
  prompt.say(
    `You're signed in to GitHub as ${login}, so that account makes every change. To use another one, press Ctrl+C and run gh auth switch, or gh auth login to add it.\n`,
  );
  const owner = hasOwner ? login : await askOwner(prompt, login);
  return { name, owner, pebble };
}

function readName(root) {
  try {
    return JSON.parse(readFileSync(join(root, "package.json"), "utf8")).name;
  } catch {
    return basename(root);
  }
}

async function updateRepo(root, tools) {
  const { prompt } = tools;
  const hasOwner = ownersFiles.some((path) => existsSync(join(root, path)));
  const values = await readValues(readName(root), tools, hasOwner);
  const files = { ...readKit(values), ...readReview(root) };
  if (hasOwner) delete files[".github/CODEOWNERS"];
  const changed = await updateFiles(root, files, prompt);
  prompt.say(
    changed.length
      ? `Files changed: ${changed.length}. Look them over, then open a PR.`
      : "Nothing changed.",
  );
  await publish(root, values.name, tools, changed);
}

async function createApp(folder, tools) {
  const { prompt } = tools;
  const name =
    folder ??
    (await prompt.ask(
      "What's your app called? Use lowercase letters, numbers and dashes:",
    ));
  if (!usableName.test(name) || name.length > 40) {
    throw new Error(
      `"${name}" can't be an app's name. Use up to 40 lowercase letters, numbers and dashes, like my-app.`,
    );
  }
  const root = resolve(name);
  if (existsSync(join(root, settingsFile))) {
    return updateRepo(root, tools);
  }
  if (existsSync(root) && readdirSync(root).length) {
    throw new Error(
      `${root} already has files in it. Pick another name, or run pebble check inside it to see what it's missing.`,
    );
  }

  const values = await readValues(name, tools);
  const files = readApp(values);
  prompt.say(
    `\nPebble will make a React and TypeScript app in ${root}, with @${values.owner} as the code owner:\n`,
  );
  prompt.say(
    Object.keys(files)
      .map((path) => `  ${path}`)
      .join("\n"),
  );
  if (!(await prompt.confirm("\nMake these files?"))) {
    return prompt.say("Nothing was made.");
  }
  git("init", "--quiet", "--initial-branch=main", root);
  writeAll(root, files);
  prompt.say(`\nYour app is in ${root}. To see it, run these there:\n`);
  prompt.say("  npm ci\n  npm run dev");
  await publish(root, name, tools);
}

async function isOnline(url) {
  try {
    return (await fetch(url)).status !== 404;
  } catch {
    return true;
  }
}

export async function runSetup(folder, version, changes) {
  const github = (path, change) => callGitHub(".", path, change);
  const tools = {
    version,
    github,
    run: runProgram,
    isOnline,
    prompt: changes?.prompt ?? openPrompt(),
    ...changes,
  };
  try {
    const root = folder === undefined && findRepo();
    if (root && existsSync(join(root, settingsFile))) {
      await updateRepo(root, tools);
    } else {
      await createApp(folder, tools);
    }
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  } finally {
    tools.prompt.close();
  }
}
