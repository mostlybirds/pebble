import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkRules } from "../src/check/command.js";
import { readFiles } from "../src/check/files.js";
import { readGitHub, repoPath } from "../src/check/github.js";
import {
  cloudProblem,
  coversMerges,
  guardsMerges,
} from "../src/check/hooks.js";
import { writeReport } from "../src/check/report.js";
import { makeFolder, makeRepo } from "./helpers/repo.js";

const command = fileURLToPath(new URL("../bin/pebble.js", import.meta.url));
const settingsFile = ".claude/settings.json";
const guard = ".claude/hooks/guard.mjs";
const refused = { message: "Not Found", reason: "You can't see this" };
const paidOnly = {
  message: "Upgrade to GitHub Pro or make this repository public.",
  reason: "You can't see this",
};

function hookSettings(hook, event = "PreToolUse") {
  const group = { matcher: "Bash", hooks: [{ type: "command", ...hook }] };
  return JSON.stringify({ hooks: { [event]: [group] } });
}

const goodFiles = {
  "CLAUDE.md": "# Birds\n",
  [guard]: "// Asks before gh pr merge\n",
  [settingsFile]: hookSettings({
    command: "node",
    args: [`\${CLAUDE_PROJECT_DIR}/${guard}`],
  }),
};

const pullRequestRule = {
  type: "pull_request",
  ruleset_id: 1,
  parameters: { required_approving_review_count: 0 },
};
const checkRule = {
  type: "required_status_checks",
  ruleset_id: 1,
  parameters: { required_status_checks: [{ context: "check" }] },
};
const person = { type: "User", permissions: { push: true } };

const goodGitHub = {
  "": {
    body: {
      full_name: "birds/nest",
      private: false,
      default_branch: "main",
      security_and_analysis: {
        secret_scanning_push_protection: { status: "enabled" },
      },
    },
  },
  "rules/branches/main?per_page=100": { body: [pullRequestRule, checkRule] },
  "rulesets/1": {
    body: { current_user_can_bypass: "never", bypass_actors: [] },
  },
  "branches/main/protection": {
    message: "Branch not protected",
    reason: "You can't see this",
  },
  "actions/permissions": {
    body: { enabled: true, sha_pinning_required: true },
  },
  "private-vulnerability-reporting": { body: { enabled: true } },
  "collaborators?per_page=100": { body: [person] },
};

function readFake(changes = {}) {
  const answers = { ...goodGitHub, ...changes };
  return readGitHub(async (path) => {
    const answer = answers[path.replace(/^repos\/[^/]+\/[^/]+\/?/, "")];
    assert.ok(answer, `asked for ${path}`);
    return answer;
  }, "repos/birds/nest");
}

function commit(folder) {
  const author = [
    "-c",
    "user.name=Robin",
    "-c",
    "user.email=robin@example.com",
  ];
  const options = ["commit", "--quiet", "--no-verify", "--message", "Birds"];
  execFileSync("git", ["-C", folder, ...author, ...options]);
}

function fakeFiles(contents) {
  return {
    isCommitted: (path) => path in contents,
    isRunnable: (path) => path === ".claude/program.sh",
    isOnlyHere: (path) => path === "local.mjs",
    read: (path) => contents[path],
  };
}

async function statuses({ files = goodFiles, github } = {}) {
  const context = {
    files: fakeFiles(files),
    github: await readFake(github),
  };
  return Object.fromEntries(
    checkRules(context).map(({ rule, ...result }) => [rule.id, result]),
  );
}

test("passes a repo with everything in place", async () => {
  const results = await statuses();
  const found = Object.entries(results).map(([id, { status }]) => [id, status]);
  assert.deepEqual(Object.fromEntries(found), {
    "claude-md": "ok",
    "claude-settings": "ok",
    "merge-guard": "ok",
    "cloud-hooks": "ok",
    "pull-requests": "ok",
    "required-check": "ok",
    approval: "notNeeded",
    "pinned-actions": "ok",
    "push-protection": "ok",
    "vulnerability-reports": "ok",
  });
});

const fileCases = {
  "no CLAUDE.md": [{}, "claude-md", "missing"],
  "an empty CLAUDE.md": [{ "CLAUDE.md": "\n" }, "claude-md", "missing"],
  "an AGENTS.md": [{ "AGENTS.md": "# Birds\n" }, "claude-md", "ok"],
  "a personal import": [
    { "CLAUDE.md": "Read @~/.claude/me.md\n" },
    "claude-md",
    "missing",
  ],
  "a personal import in code": [
    { "CLAUDE.md": "Not `@~/.claude/me.md`\n" },
    "claude-md",
    "ok",
  ],
  "no settings": [{}, "claude-settings", "missing"],
  "broken settings": [{ [settingsFile]: "{" }, "claude-settings", "missing"],
  "a merge guard behind broken settings": [
    { [settingsFile]: "{" },
    "merge-guard",
    "unknown",
  ],
  "a rule that asks before merging": [
    { [settingsFile]: '{"permissions":{"ask":["Bash(gh pr merge *)"]}}' },
    "merge-guard",
    "ok",
  ],
  "a rule that allows merging": [
    { [settingsFile]: '{"permissions":{"allow":["Bash(gh pr merge *)"]}}' },
    "merge-guard",
    "missing",
  ],
  "a merge hook that runs too late": [
    { [settingsFile]: hookSettings({ command: "merge" }, "PostToolUse") },
    "merge-guard",
    "missing",
  ],
  "a merge hook that can't run in the cloud": [
    { [settingsFile]: hookSettings({ command: "node ~/merge.mjs" }) },
    "merge-guard",
    "missing",
  ],
  "hooks turned off": [
    {
      [settingsFile]: hookSettings({ command: "merge" }).replace(
        "{",
        '{"disableAllHooks":true,',
      ),
    },
    "cloud-hooks",
    "missing",
  ],
  "no hooks": [{ [settingsFile]: "{}" }, "cloud-hooks", "notNeeded"],
};

for (const [name, [files, id, expected]] of Object.entries(fileCases)) {
  test(`finds ${name}`, async () => {
    assert.equal((await statuses({ files }))[id].status, expected);
  });
}

test("finds files that aren't committed", async (t) => {
  const folder = makeRepo(t, goodFiles);
  execFileSync("git", ["-C", folder, "add", "--all"]);
  const context = { files: readFiles(folder), github: { reason: "x" } };
  const [guide, settings] = checkRules(context);
  assert.match(guide.detail, /CLAUDE\.md .* isn't committed/);
  assert.match(settings.detail, /settings\.json .* isn't committed/);
});

test("reads committed files only", (t) => {
  const folder = makeRepo(t, { "a.md": "old", "b.sh": "" });
  const index = ["-C", folder, "update-index", "--add"];
  const options = { input: "../a.md", encoding: "utf8" };
  const store = ["-C", folder, "hash-object", "-w", "--stdin"];
  const hash = execFileSync("git", store, options).trim();
  execFileSync("git", ["-C", folder, "add", "--all"]);
  execFileSync("git", [...index, "--chmod=+x", "b.sh"]);
  execFileSync("git", [...index, "--cacheinfo", `120000,${hash},c/link.md`]);
  commit(folder);
  writeFileSync(join(folder, "a.md"), "new");

  const found = readFiles(folder);
  assert.equal(found.read("a.md"), "old");
  assert.equal(found.read("c/link.md"), "old");
  assert.equal(found.read("d.md"), undefined);
  assert.equal(found.isRunnable("a.md"), false);
  assert.equal(found.isRunnable("b.sh"), true);
});

const files = fakeFiles({
  ".claude/a.mjs": "",
  ".claude/program.sh": "",
  ".claude/mine.mjs": 'read("/Users/robin/seeds")',
  ".claude/mine.py": 'open("C:\\\\Users\\\\robin")',
  ".claude/escapes.sh": "printf '%s:\\n' a | sed 's:/a:/b:'",
});
const root = "$" + "{CLAUDE_PROJECT_DIR}/.claude";

const goodHooks = {
  "a script in the repo": { command: "node", args: [`${root}/a.mjs`] },
  "a quoted path": { command: 'node "$CLAUDE_PROJECT_DIR"/.claude/a.mjs' },
  "a relative path": { command: "node .claude/a.mjs && echo done" },
  "a program": { command: `"${root}/program.sh"` },
  "a script with escapes": { command: "bash .claude/escapes.sh" },
  "colons in sed": { command: "sed 's:/a:/b:' a.txt" },
  "a web address": { command: "curl https://example.com/home/a" },
  "a date format": { command: "date +%Y%m%d && printf '%s%s' a b" },
  "a log file": { command: `echo hi >> "${root}"/hook.log` },
  "a home folder in PATH": { command: 'export PATH="$HOME/bin:$PATH"; ls' },
  "a prompt": { type: "prompt", prompt: "Is ~/ fine?" },
};
for (const [name, hook] of Object.entries(goodHooks)) {
  test(`allows a cloud hook with ${name}`, () => {
    assert.equal(cloudProblem({ type: "command", ...hook }, files), undefined);
  });
}

const badHooks = {
  "node C:/Users/robin/a.mjs": /somebody's own computer/,
  "node /c/Users/robin/a.mjs": /somebody's own computer/,
  "/Users/robin/a.sh": /somebody's own computer/,
  "node ~/.claude/a.mjs": /somebody's own computer/,
  'node "$HOME/a.mjs"': /somebody's own computer/,
  "node .claude/mine.mjs": /mine\.mjs, which uses a path/,
  "python3 .claude/mine.py": /mine\.py, which uses a path/,
  "node D:/tools/a.mjs": /somebody's own computer/,
  "node .claude/gone.mjs": /isn't committed/,
  ".claude/a.mjs": /as a program/,
  [`node "${root}\\a.mjs"`]: /Linux needs/,
  "node %CLAUDE_PROJECT_DIR%/a.mjs": /only works on Windows/,
  "node .claude/a.mjs && powershell -File b": /only works on Windows/,
};
for (const [command, expected] of Object.entries(badHooks)) {
  test(`rejects a cloud hook that runs ${command}`, () => {
    const problem = cloudProblem({ type: "command", command }, files);
    assert.match(problem ?? "", expected);
  });
}

test("knows which rules cover merges", () => {
  for (const rule of [
    "Bash",
    "Bash(*)",
    "Bash(gh *)",
    "Bash(gh:*)",
    "Bash(gh pr:*)",
    "Bash(gh pr merge *)",
    "Bash(gh pr merge:*)",
    "Bash(gh pr merge*)",
  ]) {
    assert.equal(coversMerges(rule), true, rule);
  }
  for (const rule of [
    "Edit",
    "Bash(git merge *)",
    "Bash(gh pr merge)",
    "Bash(gh pr merge 12)",
    "Bash(gh pr merge --admin *)",
  ]) {
    assert.equal(coversMerges(rule), false, rule);
  }
});

test("knows which hooks guard merges", () => {
  const hook = { type: "command", event: "PreToolUse", command: "echo merge" };
  assert.equal(guardsMerges(hook, files), true);
  assert.equal(guardsMerges({ ...hook, if: "Bash(gh *)" }, files), true);
  for (const change of [
    { event: "PostToolUse" },
    { matcher: "Edit" },
    { matcher: "BashOutput" },
    { async: true },
    { if: "Bash(git push *)" },
    { command: "git merge-base a b" },
  ]) {
    assert.equal(guardsMerges({ ...hook, ...change }, files), false);
  }
});

test("reads the repo this folder was cloned from", (t) => {
  const folder = makeRepo(t, {});
  assert.equal(repoPath(folder), "repos/{owner}/{repo}");
  const add = ["-C", folder, "remote", "add", "origin"];
  execFileSync("git", [...add, "git@github.com:birds/nest.git"]);
  assert.equal(repoPath(folder), "repos/birds/nest");
});

const skipping = (mode, actors) => ({
  "rulesets/1": {
    body: { current_user_can_bypass: mode, bypass_actors: actors },
  },
});
const admins = { actor_type: "RepositoryRole", bypass_mode: "always" };
const robot = { actor_type: "Integration", bypass_mode: "always" };
const bypass = {
  "rulesets/1": { body: { current_user_can_bypass: "always" } },
};
const rulesPath = "rules/branches/main?per_page=100";
const classicPath = "branches/main/protection";
const classic = (isStrict) => ({
  [rulesPath]: { body: [] },
  [classicPath]: {
    body: {
      required_pull_request_reviews: { required_approving_review_count: 1 },
      required_status_checks: { contexts: ["check"], checks: [] },
      enforce_admins: { enabled: isStrict },
    },
  },
});
const two = { "collaborators?per_page=100": { body: [person, person] } };

const githubCases = {
  "no branch rules": [
    { [rulesPath]: { body: [] } },
    "pull-requests",
    "missing",
  ],
  "no required check": [
    { [rulesPath]: { body: [pullRequestRule] } },
    "required-check",
    "missing",
  ],
  "rules people can skip": [bypass, "pull-requests", "missing"],
  "rules that don't apply to you": [
    skipping("exempt", []),
    "pull-requests",
    "missing",
  ],
  "rules you can only skip in a PR": [
    skipping("pull_requests_only", []),
    "pull-requests",
    "ok",
  ],
  "a check you can skip in a PR": [
    skipping("pull_requests_only", []),
    "required-check",
    "missing",
  ],
  "rules an admin can skip": [
    skipping("never", [admins]),
    "required-check",
    "missing",
  ],
  "rules an app can skip": [skipping("never", [robot]), "required-check", "ok"],
  "older branch protection someone can skip": [
    {
      [rulesPath]: { body: [] },
      [classicPath]: {
        body: {
          required_pull_request_reviews: {
            bypass_pull_request_allowances: { users: [person] },
          },
          enforce_admins: { enabled: true },
        },
      },
    },
    "pull-requests",
    "missing",
  ],
  "rules with an unknown bypass": [
    { "rulesets/1": refused },
    "pull-requests",
    "unknown",
  ],
  "older branch protection": [classic(true), "required-check", "ok"],
  "older branch protection admins can skip": [
    classic(false),
    "pull-requests",
    "missing",
  ],
  "branch protection it can't see": [
    { [rulesPath]: { body: [] }, [classicPath]: refused },
    "pull-requests",
    "unknown",
  ],
  "no approval with two people": [two, "approval", "missing"],
  "an approval with two people": [
    { ...two, ...classic(true) },
    "approval",
    "ok",
  ],
  "people it can't see": [
    { "collaborators?per_page=100": refused },
    "approval",
    "unknown",
  ],
  "unpinned actions": [
    {
      "actions/permissions": {
        body: { enabled: true, sha_pinning_required: false },
      },
    },
    "pinned-actions",
    "missing",
  ],
  "Actions turned off": [
    { "actions/permissions": { body: { enabled: false } } },
    "pinned-actions",
    "notNeeded",
  ],
  "settings it can't see": [
    { "actions/permissions": refused },
    "pinned-actions",
    "unknown",
  ],
  "no private reports": [
    { "private-vulnerability-reporting": { body: { enabled: false } } },
    "vulnerability-reports",
    "missing",
  ],
  "security settings it can't see": [
    { "": { body: { ...goodGitHub[""].body, security_and_analysis: null } } },
    "push-protection",
    "unknown",
  ],
};

for (const [name, [github, id, expected]] of Object.entries(githubCases)) {
  test(`finds ${name}`, async () => {
    assert.equal((await statuses({ github }))[id].status, expected);
  });
}

async function report(changes, exceptions) {
  const files = fakeFiles({});
  const github = await readFake(changes);
  const results = checkRules({ files, github }, exceptions);
  return writeReport(github.name, "main", results);
}

test("says when it can't see who else can skip a rule", async () => {
  const text = await report(skipping("never"));
  assert.match(text, /through a PR \(for you\. Only an admin can see/);
});

test("sums up a private repo in one line", async () => {
  const body = {
    ...goodGitHub[""].body,
    private: true,
    security_and_analysis: null,
  };
  const text = await report({
    "": { body },
    [rulesPath]: paidOnly,
    [classicPath]: paidOnly,
    "private-vulnerability-reporting": refused,
  });
  assert.match(
    text,
    /^- Private repo: branch protection, push protection, and private vulnerability reports not checked$/m,
  );
  assert.doesNotMatch(text, /Couldn't check/);
});

test("says why GitHub couldn't be checked", async () => {
  const text = await report({ "": refused });
  assert.match(text, /## Couldn't check: 6/);
  assert.match(text, /\*\*: You can't see this\.$/m);
});

test("gives a reason and a fix for everything missing", async () => {
  const text = await report({}, ["claude-settings"]);
  assert.match(text, /## Missing: 2/);
  assert.equal(text.match(/^ {2}- Why: /gm).length, 2);
  assert.equal(text.match(/^ {2}- Fix: /gm).length, 2);
  assert.match(text, /Skipped with --except claude-settings/);
});

function run(folder, ...options) {
  return spawnSync(process.execPath, [command, "check", ...options], {
    cwd: folder,
    encoding: "utf8",
  });
}

test("fails when it couldn't check GitHub", (t) => {
  const { status, stdout } = run(makeRepo(t, {}));
  assert.equal(status, 1);
  assert.match(stdout, /## Couldn't check: 6/);
});

test("rejects a rule it doesn't know", (t) => {
  const { status, stderr } = run(makeFolder(t), "--except", "birds");
  assert.equal(status, 1);
  assert.match(stderr, /no rule called "birds"/);
});

test("fails outside a repo", (t) => {
  const { status, stderr } = run(makeFolder(t));
  assert.equal(status, 1);
  assert.match(stderr, /Nothing was checked/);
});
