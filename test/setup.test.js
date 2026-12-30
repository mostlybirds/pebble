import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkRules } from "../src/check/command.js";
import { readFiles } from "../src/check/files.js";
import { runSetup } from "../src/setup/command.js";
import { readApp } from "../src/setup/files.js";
import { makeFolder } from "./helpers/repo.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const sha = "a".repeat(40);
const values = { name: "nest", owner: "robin", pebble: sha };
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
  const tools = { github: signedIn, prompt, ...changes };
  const before = process.cwd();
  const status = await runSetup(folder, version, tools);
  process.chdir(before);
  return { status, questions, output: output.join("\n") };
}

test("makes an app that passes Pebble's own checks", async (t) => {
  const folder = join(enterFolder(t), "nest");
  assert.equal((await setUp("nest", ["n"])).status, 0);
  assert.throws(() => readFileSync(join(folder, "package.json")));
  assert.equal((await setUp(undefined, ["nest", "y"])).status, 0);

  const git = (...options) => execFileSync("git", ["-C", folder, ...options]);
  const who = ["-c", "user.name=Robin", "-c", "user.email=robin@example.com"];
  git("add", "--all");
  git(...who, "commit", "--quiet", "-m", "Start with Pebble");
  const context = { files: readFiles(folder), github: { reason: "x" } };
  const found = checkRules(context).filter(({ rule }) => !rule.isOnGitHub);
  assert.deepEqual(
    found.map(({ status }) => status),
    ["ok", "ok", "ok", "ok"],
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
  await setUp("nest", ["y"]);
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
  assert.equal(kept.questions.length, 2);
  assert.match(kept.output, /^-Mine$/m);
  assert.match(kept.output, /Nothing changed/);
  assert.match(readFileSync(at("CLAUDE.md"), "utf8"), /Mine/);

  const replaced = await setUp("nest", ["y", "y"]);
  assert.match(replaced.output, /Files changed: 2/);
  assert.equal(readFileSync(at("CLAUDE.md"), "utf8"), guide);
  assert.equal(readFileSync(at("pebble.json"), "utf8"), "{}");
  assert.equal(readFileSync(at("src/App.tsx"), "utf8"), "mine");
});

test("stops before it writes when something's wrong", async (t) => {
  enterFolder(t);
  mkdirSync("full");
  writeFileSync("full/a.txt", "mine");
  const signedOut = { github: async () => ({ reason: "Sign in" }) };
  assert.equal((await setUp("full", ["y"])).status, 1);
  assert.equal((await setUp("../nest", ["y"])).status, 1);
  assert.equal((await setUp("nest", ["y"], signedOut)).status, 1);
  assert.throws(() => readFileSync("nest/package.json"));
});

test("pins a release by its tag", async (t) => {
  enterFolder(t);
  const asked = [];
  const github = async (path) => {
    asked.push(path);
    return signedIn(path);
  };
  await setUp("nest", ["y"], { github, version: "1.2.3" });
  assert.equal(asked.at(-1), "repos/mostlybirds/pebble/commits/v1.2.3");
  const workflow = readFileSync("nest/.github/workflows/pebble.yml", "utf8");
  assert.match(workflow, new RegExp(`@${sha} # v1\\.2\\.3\n`));
});

test("keeps the template's actions in step with Pebble's", () => {
  const pins = (path) =>
    readFileSync(join(root, path), "utf8").match(
      /actions\/(?:checkout|setup-node)@\S+/g,
    );
  const ours = new Set(pins(".github/workflows/ci.yml"));
  const theirs = new Set(pins("template/app/.github/workflows/app.yml"));
  assert.deepEqual(theirs, ours);
});
