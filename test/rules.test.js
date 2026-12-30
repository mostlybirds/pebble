import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  branchProblem,
  openerProblem,
  readSettings,
  ruleIds,
  titleProblem,
} from "../src/rules/rules.js";
import { makeFolder, makeRepo } from "./helpers/repo.js";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const goodBody = "In this PR I:\n\n- Add a nest";

test("knows good and bad branch names", () => {
  for (const name of [
    "main",
    "ABC-123",
    "fix/login",
    "claude/add-nest-x1Y",
    "patch-1",
    "revert-12-fix/login",
  ]) {
    assert.equal(branchProblem(name), undefined, name);
  }
  for (const name of ["nest", "Fix/login", "ABC-123-login", "fix/"]) {
    assert.match(branchProblem(name) ?? "", /clearer name/, name);
  }
});

test("knows good and bad commit titles", () => {
  for (const title of [
    "Add a nest",
    "ABC-1 Add a nest",
    "Élan",
    "3 birds",
    "巣を作る",
    'Revert "add a nest"',
  ]) {
    assert.equal(titleProblem(title), undefined, title);
  }
  for (const [title, expected] of [
    ["add a nest", /capital/],
    ["Add a nest.", /period/],
    ["A".repeat(73), /too long/],
    ["fixup! Add a nest", /Fold it/],
  ]) {
    assert.match(titleProblem(title) ?? "", expected);
  }
});

test("knows good and bad PR descriptions", () => {
  for (const body of [
    goodBody,
    "## What changed\r\n<!-- hi -->\r\nIn this PR I:\r\n- Add a nest",
  ]) {
    assert.equal(openerProblem(body), undefined, body);
  }
  for (const body of ["", null, "Adds a nest", "In this PR I:\n\n-"]) {
    assert.match(openerProblem(body) ?? "", /should start with/, body);
  }
});

test("explains a broken settings file", () => {
  assert.match(readSettings("{").problem, /valid JSON/);
  assert.match(
    readSettings('\uFEFF{"rules":{"birds":true}}').problem,
    /"birds"/,
  );
  assert.equal(readSettings("{").isOn("comments"), true);
});

test("ships every rule turned on", () => {
  const { rules } = JSON.parse(readFileSync(at("template/kit/pebble.json")));
  assert.deepEqual(rules, Object.fromEntries(ruleIds.map((id) => [id, true])));
});

function commit(folder, title) {
  const who = ["-c", "user.name=Robin", "-c", "user.email=robin@example.com"];
  const options = ["commit", "--quiet", "--allow-empty", "-m", title];
  execFileSync("git", ["-C", folder, ...who, ...options]);
}

function runRules(folder, pr) {
  const event = join(folder, "event.json");
  writeFileSync(event, JSON.stringify({ pull_request: pr }));
  return spawnSync(process.execPath, [at("bin/pebble.js"), "rules"], {
    cwd: folder,
    env: { ...process.env, GITHUB_ACTIONS: "1", GITHUB_EVENT_PATH: event },
    encoding: "utf8",
  });
}

test("checks a PR in GitHub Actions", (t) => {
  const folder = makeRepo(t, {});
  commit(folder, "Start");
  execFileSync("git", ["-C", folder, "checkout", "--quiet", "-b", "nest"]);
  commit(folder, "add a nest");
  execFileSync("git", ["-C", folder, "checkout", "--quiet", "--detach", "@~"]);
  const who = ["-c", "user.name=Robin", "-c", "user.email=robin@example.com"];
  const merge = ["merge", "--quiet", "--no-ff", "-m", "merge it", "nest"];
  execFileSync("git", ["-C", folder, ...who, ...merge]);

  const pr = {
    user: { login: "robin" },
    title: "Add a nest",
    body: "Hi",
    head: { ref: "nest" },
  };
  const { status, stdout } = runRules(folder, pr);
  assert.equal(status, 1);
  assert.equal(stdout.match(/^::error::/gm).length, 3);
  assert.doesNotMatch(stdout, /merge it/);
  assert.equal(
    runRules(folder, { ...pr, user: { login: "dependabot[bot]" } }).status,
    0,
  );

  writeFileSync(join(folder, "a.py"), "# not a label, at all\n");
  const bot = { ...pr, user: { login: "dependabot[bot]" } };
  assert.equal(runRules(folder, bot).status, 1);
  writeFileSync(join(folder, "pebble.json"), '{"rules":{"comments":false}}');
  assert.equal(runRules(folder, bot).status, 0);
});

test("can't be tricked into other log commands", (t) => {
  const folder = makeRepo(t, {
    "pebble.json": '{"rules":{"a\\n::warning::b":true}}',
  });
  const { status, stdout } = runRules(folder);
  assert.equal(status, 1);
  assert.doesNotMatch(stdout, /^::warning/m);
});

test("fails outside a repo", (t) => {
  const { status, stderr } = runRules(makeFolder(t));
  assert.equal(status, 1);
  assert.match(stderr, /Nothing was checked/);
});
