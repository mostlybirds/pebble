import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkRules } from "../src/check/command.js";
import { readFiles } from "../src/check/files.js";
import { freePlan } from "../src/github.js";
import { runSetup } from "../src/setup/command.js";
import { readApp } from "../src/setup/files.js";
import { offerSettings } from "../src/setup/settings.js";
import { makeFolder } from "./helpers/repo.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const sha = "a".repeat(40);
const values = { name: "nest", owner: "robin", pebble: sha };
function run(...request) {
  throw new Error(`Tests can't run ${request.join(" ")}`);
}
const signedIn = async (path) =>
  path === "user" ? { body: { login: "robin" } } : { body: { sha } };

// Leave before the folder's deleted
function enterFolder(t) {
  const before = process.cwd();
  t.after(() => process.chdir(before));
  const folder = makeFolder(t);
  process.chdir(folder);
  return folder;
}

async function setUp(folder, answers, { version = "0.0.0", ...changes } = {}) {
  const output = [];
  const questions = [];
  const ask = async (question) => {
    questions.push(question);
    return answers.shift() ?? "";
  };
  const prompt = {
    ask,
    say: (text) => output.push(text),
    confirm: async (question) => (await ask(question)) === "y",
    close: () => {},
  };
  const tools = {
    github: signedIn,
    isOnline: async () => false,
    run,
    prompt,
    ...changes,
  };
  const before = process.cwd();
  const status = await runSetup(folder, version, tools);
  process.chdir(before);
  return { status, questions, output: output.join("\n") };
}

test("makes an app that passes Pebble's own checks", async (t) => {
  const folder = join(enterFolder(t), "nest");
  assert.equal((await setUp("nest", ["", "n"])).status, 0);
  assert.throws(() => readFileSync(join(folder, "package.json")));
  assert.equal((await setUp(undefined, ["nest", "", "y"])).status, 0);

  const git = (...options) => execFileSync("git", ["-C", folder, ...options]);
  const who = ["-c", "user.name=Robin", "-c", "user.email=robin@example.com"];
  git("add", "--all");
  git(...who, "commit", "--quiet", "-m", "Start with Pebble");
  const context = { files: readFiles(folder), github: { reason: "x" } };
  const found = checkRules(context).filter(({ rule }) => !rule.isOnGitHub);
  assert.deepEqual(
    found.map(({ status }) => status),
    ["ok", "ok", "ok", "notNeeded"],
  );
  const command = [join(root, "bin/pebble.js"), "rules"];
  const env = { ...process.env, GITHUB_ACTIONS: "", GITHUB_EVENT_PATH: "" };
  const rules = spawnSync(process.execPath, command, { cwd: folder, env });
  assert.equal(rules.status, 0, String(rules.stdout));
});

test("fills in every blank", () => {
  const files = readApp(values);
  assert.doesNotMatch(JSON.stringify(files), /__[a-z]+__/);
  assert.equal(files[".github/CODEOWNERS"], "* @robin\n");
  assert.match(files[".github/workflows/pebble.yml"], new RegExp(`@${sha}\n`));
  assert.ok(files[".gitignore"] && files["biome.json"]);
});

test("is safe to run again", async (t) => {
  const parent = enterFolder(t);
  await setUp("nest", ["", "y"]);
  assert.match((await setUp("nest", [])).output, /Nothing changed/);

  const at = (path) => join(parent, "nest", path);
  const guide = readFileSync(at("CLAUDE.md"), "utf8");
  writeFileSync(at("CLAUDE.md"), `${guide}\nMine\n`);
  writeFileSync(at("pebble.json"), "{}");
  writeFileSync(at("src/App.tsx"), "mine");
  writeFileSync(
    at("biome.json"),
    readFileSync(at("biome.json"), "utf8").replaceAll("\n", "\r\n"),
  );
  rmSync(at(".claude/settings.json"));

  const kept = await setUp("nest", []);
  assert.equal(kept.questions.length, 3);
  assert.match(kept.output, /^-Mine$/m);
  assert.match(kept.output, /Nothing changed/);
  assert.match(readFileSync(at("CLAUDE.md"), "utf8"), /Mine/);

  const replaced = await setUp("nest", ["y", "y"]);
  assert.match(replaced.output, /Files changed: 2/);
  assert.equal(readFileSync(at("CLAUDE.md"), "utf8"), guide);
  assert.equal(readFileSync(at("pebble.json"), "utf8"), "{}");
  assert.equal(readFileSync(at("src/App.tsx"), "utf8"), "mine");
});

test("asks who the code owner is", async (t) => {
  enterFolder(t);
  const readOwners = () => readFileSync("nest/.github/CODEOWNERS", "utf8");
  const bot = async (path) =>
    path === "user" ? { body: { login: "nest-bot" } } : signedIn(path);
  const tools = { github: bot };

  assert.equal((await setUp("nest", ["robin wren", "y"], tools)).status, 1);
  assert.throws(readOwners);

  const made = await setUp("nest", ["@robin", "y"], tools);
  assert.match(made.questions[0], /approve changes.+\[nest-bot\]/);
  assert.match(made.output, /signed in to GitHub as nest-bot/);
  assert.match(made.output, /with @robin as the code owner/);
  assert.equal(readOwners(), "* @robin\n");

  const again = await setUp("nest", [], tools);
  assert.doesNotMatch(again.questions.join("\n"), /approve changes/);
  assert.equal(readOwners(), "* @robin\n");

  renameSync("nest/.github/CODEOWNERS", "nest/CODEOWNERS");
  const moved = await setUp("nest", [], tools);
  assert.doesNotMatch(moved.questions.join("\n"), /approve|CODEOWNERS/);
  assert.throws(readOwners);

  rmSync("nest/CODEOWNERS");
  await setUp("nest", ["birds/robins", "y"], tools);
  assert.equal(readOwners(), "* @birds/robins\n");

  rmSync("nest/.github/CODEOWNERS");
  await setUp("nest", ["", "y"], tools);
  assert.equal(readOwners(), "* @nest-bot\n");
});

test("stops before it writes when something's wrong", async (t) => {
  enterFolder(t);
  mkdirSync("full");
  writeFileSync("full/a.txt", "mine");
  const signedOut = { github: async () => ({ reason: "Sign in" }) };
  assert.equal((await setUp("full", ["y"])).status, 1);
  assert.equal((await setUp("../nest", ["y"])).status, 1);
  assert.equal((await setUp("nest", ["", "y"], signedOut)).status, 1);
  assert.throws(() => readFileSync("nest/package.json"));
});

test("pins a release by its tag", async (t) => {
  enterFolder(t);
  const asked = [];
  const github = async (path) => {
    asked.push(path);
    return signedIn(path);
  };
  await setUp("nest", ["", "y"], { github, version: "1.2.3" });
  assert.equal(asked.at(-1), "repos/mostlybirds/pebble/commits/v1.2.3");
  const workflow = readFileSync("nest/.github/workflows/pebble.yml", "utf8");
  assert.match(workflow, new RegExp(`@${sha} # v1\\.2\\.3\n`));
});

test("keeps the template's actions in step with Pebble's", () => {
  const pins = (path) =>
    readFileSync(join(root, path), "utf8").match(
      /(?:actions\/(?:checkout|setup-node)|anthropics\/[\w-]+)@\S+/g,
    );
  const ours = new Set(pins(".github/workflows/ci.yml"));
  const review = ".github/workflows/claude-review.yml";
  assert.deepEqual(pins(`template/extras/review/${review}`), pins(review));
  for (const folder of ["app", "extras/metrics"]) {
    const theirs = pins(`template/${folder}/.github/workflows/app.yml`);
    assert.deepEqual(new Set(theirs), ours);
  }
});

// A made-up GitHub
function fakeGitHub(repo = {}) {
  const sent = [];
  const rulesets = [];
  const answers = {
    user: { login: "robin" },
    "repos/robin/nest": {
      full_name: "robin/nest",
      private: false,
      has_pages: false,
      default_branch: "main",
      security_and_analysis: {
        secret_scanning_push_protection: { status: "disabled" },
      },
      ...repo,
    },
    "repos/robin/nest/pages": { html_url: "https://robin.github.io/nest/" },
    "repos/robin/nest/branches?per_page=1": [],
    "repos/robin/nest/rules/branches/main?per_page=100": [],
    "repos/robin/nest/actions/permissions": {
      enabled: true,
      allowed_actions: "all",
      sha_pinning_required: false,
    },
    "repos/robin/nest/private-vulnerability-reporting": { enabled: false },
    "repos/robin/nest/collaborators?per_page=100": [
      { login: "robin", type: "User", permissions: { push: true } },
      { login: "mostlybirds-bot", type: "User", permissions: { push: true } },
    ],
    "repos/robin/nest/releases?per_page=100": [],
  };
  async function github(path, { method = "GET", body } = {}) {
    if (method !== "GET") {
      sent.push({ path, method, body });
      if (path.endsWith("/pages")) {
        answers["repos/robin/nest"].has_pages = true;
      }
      if (/rulesets/.test(path)) rulesets[0] = { id: 7, ...body };
      return { body: {} };
    }
    if (path.endsWith("/rulesets?per_page=100&includes_parents=false"))
      return { body: rulesets };
    if (path.endsWith("/rulesets/7")) return { body: rulesets[0] };
    if (path.endsWith("/protection")) {
      return { message: "Branch not protected", reason: "x" };
    }
    if (path.includes("/commits/")) return { body: { sha } };
    const answer = answers[path];
    return answer
      ? { body: answer }
      : { message: "", reason: `Nothing at ${path}` };
  }
  return { github, sent, rulesets };
}

function fakeRun(folder, calls) {
  return (program, options, root) => {
    calls.push([program, ...options].join(" "));
    if (program === "gh") {
      const url = "https://github.com/robin/nest.git";
      const remote = ["-C", join(folder, "nest"), "remote", "add"];
      execFileSync("git", [...remote, "origin", url]);
    } else if (options[0] !== "push") {
      const who = ["-c", "user.name=Robin", "-c", "user.email=r@example.com"];
      execFileSync("git", [...who, ...options], { cwd: root });
    }
  };
}

test("puts an app on GitHub and turns on every setting", async (t) => {
  const folder = enterFolder(t);
  const { github, sent, rulesets } = fakeGitHub();
  const calls = [];
  const answers = ["", "y", "y", "", "oops", "public", ...Array(12).fill("y")];
  const run = fakeRun(folder, calls);
  const { status, output } = await setUp("nest", answers, { github, run });

  assert.equal(status, 0, output);
  assert.match(output, /Type public or private/);
  assert.match(output, /robin, mostlybirds-bot\. GitHub won't let you/);
  assert.match(output, /robin\/nest\/settings\/secrets\/actions\/new/);
  const extras =
    ".github/workflows/app.yml .github/workflows/claude-review.yml";
  assert.ok(
    output.includes(`git switch -c update/pebble\n  git add ${extras}\n`),
  );
  assert.match(output, /git push -u origin HEAD\n {2}gh pr create --web/);
  assert.doesNotMatch(output, /That's everything/);
  assert.deepEqual(calls, [
    "git add --all",
    "git commit --quiet -m Start with Pebble",
    "gh repo create robin/nest --public --source=.",
    "git push --quiet --set-upstream origin main",
  ]);
  assert.deepEqual(
    sent.map(({ method, path }) => `${method} ${path}`),
    [
      "POST repos/robin/nest/pages",
      "POST repos/robin/nest/actions/workflows/app.yml/dispatches",
      "PATCH repos/robin/nest",
      "POST repos/robin/nest/rulesets",
      "PUT repos/robin/nest/rulesets/7",
      "PUT repos/robin/nest/rulesets/7",
      "PUT repos/robin/nest/actions/permissions",
      "PATCH repos/robin/nest",
      "PUT repos/robin/nest/private-vulnerability-reporting",
    ],
  );
  assert.equal(sent[2].body.homepage, "https://robin.github.io/nest/");
  assert.match(
    readFileSync("nest/.github/workflows/app.yml", "utf8"),
    /chickadee/,
  );
  const [{ rules, bypass_actors, enforcement }] = rulesets;
  assert.equal(enforcement, "active");
  assert.deepEqual(bypass_actors, []);
  const byType = Object.fromEntries(rules.map((r) => [r.type, r.parameters]));
  assert.equal(byType.pull_request.required_approving_review_count, 1);
  assert.deepEqual(
    byType.required_status_checks.required_status_checks.map((c) => c.context),
    ["pebble / check", "app"],
  );
});

test("adds the extras to an app that's already live", async (t) => {
  enterFolder(t);
  const { github, sent } = fakeGitHub({ has_pages: true });
  await setUp("nest", ["", "y"]);
  const origin = ["remote", "add", "origin", "https://github.com/robin/nest"];
  execFileSync("git", origin, { cwd: "nest" });
  const tools = { github, run: () => {} };

  const none = Array(7).fill("n");
  const { output } = await setUp("nest", [...none, "y", "y", "y"], tools);
  assert.match(output, /^\+.*mostlybirds\/chickadee/m);
  assert.match(output, /app\.yml -f start-new-history=true/);
  assert.deepEqual(sent, []);
  execFileSync("git", ["switch", "-qc", "add/more"], { cwd: "nest" });
  const again = await setUp("nest", none, tools);
  assert.match(again.output, /That's everything/);
  assert.doesNotMatch(again.output, /gh pr create/);

  const git = (...options) => execFileSync("git", options, { cwd: "nest" });
  const who = ["-c", "user.name=Robin", "-c", "user.email=r@example.com"];
  writeFileSync("nest/CLAUDE.md", "mine");
  rmSync("nest/.github/workflows/claude-review.yml");
  git("add", "--all");
  git(...who, "commit", "--quiet", "-m", "Birds");
  git("branch", "update/pebble");
  git("branch", "-M", "main");
  const both = await setUp("nest", ["y", ...Array(7).fill("n"), "y"], tools);
  assert.match(both.output, /git switch -c update\/pebble-2\n/);
  assert.match(
    both.output,
    /git add CLAUDE\.md \.github\/workflows\/claude-review\.yml\n/,
  );
  assert.match(again.output, /Nothing changed/);
  assert.match(again.output, /app\.yml -f start-new-history=true/);
  assert.match(again.output, /settings\/secrets\/actions\/new/);
  assert.doesNotMatch(again.output, /Chickadee|paid Anthropic/);
  tools.isOnline = async () => true;
  const started = await setUp("nest", none, tools);
  assert.doesNotMatch(started.output, /start-new-history/);
});

test("never loosens rules that are already there", async () => {
  const { github, rulesets } = fakeGitHub();
  const parameters = {
    required_approving_review_count: 2,
    require_code_owner_review: true,
  };
  const required_status_checks = [{ context: "e2e" }];
  rulesets[0] = {
    id: 7,
    name: "Pebble",
    rules: [
      { type: "pull_request", parameters },
      {
        type: "required_status_checks",
        parameters: { required_status_checks },
      },
    ],
  };
  const prompt = { say: () => {}, confirm: async () => true };
  await offerSettings(root, "repos/robin/nest", { github, prompt });
  const [reviews, checks] = rulesets[0].rules
    .sort((a, b) => (a.type < b.type ? -1 : 1))
    .map((rule) => rule.parameters);
  assert.equal(reviews.required_approving_review_count, 2);
  assert.equal(reviews.require_code_owner_review, true);
  assert.equal(checks.required_status_checks[0].context, "e2e");
});

test("explains it when a plan doesn't include Pages", async (t) => {
  const folder = enterFolder(t);
  const { github } = fakeGitHub();
  const refuse = async (path, change) =>
    path.endsWith("/pages") ? { reason: freePlan } : github(path, change);
  const run = fakeRun(folder, []);
  const answers = ["", "y", "y", "", "private", "y", "y"];
  const tools = { github: refuse, run };
  const { status, output } = await setUp("nest", answers, tools);
  assert.equal(status, 0, output);
  assert.match(output, /Pages didn't turn on\. GitHub's free plan/);
  assert.doesNotMatch(output, /Settings > Pages/);
});

test("changes nothing on GitHub without a yes", async (t) => {
  enterFolder(t);
  const { github, sent } = fakeGitHub();
  const answers = ["", "y", "y", "", "public", "y", "n"];
  assert.equal((await setUp("nest", answers, { github })).status, 0);
  assert.deepEqual(sent, []);

  execFileSync(
    "git",
    ["remote", "add", "origin", "https://github.com/robin/nest"],
    { cwd: "nest" },
  );
  const run = () => {};
  const { status, output } = await setUp("nest", [], { github, run });
  assert.equal(status, 0, output);
  assert.match(output, /only changes through a PR/);
  assert.deepEqual(sent, []);
});
