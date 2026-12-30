import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { decide } from "../template/kit/.claude/hooks/pebble/decide.mjs";
import {
  branchProblem,
  openerProblem,
  readSettings,
  ruleIds,
  titleProblem,
} from "../template/kit/.claude/hooks/pebble/rules.mjs";
import { makeFolder, makeRepo } from "./helpers/repo.js";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const goodBody = "In this PR I:\n\n- Add a nest";
const goodPr = `gh pr create --title "Add a nest" --body "${goodBody}"`;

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

const repo = {
  settings: readSettings(),
  at: (folder) =>
    folder === "../main" ? { ...repo, branch: () => "main" } : repo,
  hasBranch: (name) => ["main", "fix/nest"].includes(name),
  hasTag: (name) => name === "v1.0.0",
  branch: () => "fix/nest",
  mainBranch: () => "main",
  unpushedTitles: () => ["Add a nest"],
  read: (file) =>
    ({ "good.md": goodBody, "bad.md": "Hi", "msg.txt": "Add a nest" })[file],
};
function decideOn(command, changes) {
  const input = { tool_name: "Bash", tool_input: { command } };
  return decide(input, { ...repo, ...changes })?.permissionDecision;
}

const decisions = {
  ask: [
    "git checkout main && git merge fix/nest && git push",
    "git switch main; git push",
    "cd ../main && git push",
    "git -C ../main push",
    'cd "$FOLDER" && git push',
    "git push --all",
    "git push origin HEAD:heads/main",
    "git push origin HEAD:$B",
    "(git push origin main)",
    "bash -c 'gh pr merge 3'",
    "bash <<'EOF'\ngh pr merge 3\nEOF",
    "echo $(gh pr merge 3)",
    "GH_TOKEN=x timeout 60 gh.exe pr merge 3",
    "gh pr list --json number --jq .[].number | xargs -n 1 gh pr merge",
    "gh api -X PATCH repos/birds/nest/git/refs/heads/main -f sha=abc",
    "gh api -X PUT repos/birds/nest/contents/a.md -f message=Hi",
    "gh api graphql -f query='mutation{mergeBranch(input:{})}'",
    "gh api graphql -f query='mutation{createCommitOnBranch(input:{})}'",
    "gh pr merge 12 --squash",
    "gh -R birds/nest pr merge 12",
    "cd web && gh pr \\\n merge",
    "gh api -X PUT repos/birds/nest/pulls/12/merge",
    'curl -X PUT "https://api.github.com/repos/birds/nest/pulls/$N/merge"',
    "gh api graphql -f query='mutation{mergePullRequest(input:{})}'",
    "gh api repos/birds/nest/merges -f base=main -f head=fix/nest",
    "git push origin main",
    "git push origin HEAD:main",
    "git -C nest push --force origin +fix/nest:refs/heads/main",
  ],
  deny: [
    "bash -c 'git checkout -b nest'",
    'gh pr create --title "add a nest"',
    'git commit -q -m "Add a nest" && git commit -m "oops"',
    "git checkout -b nest",
    "git switch --create=nest",
    "git worktree add -b nest ../nest",
    "git branch -m nest",
    "git push origin HEAD:nest",
    'git commit -m "add a nest"',
    "git commit -am 'Add a nest.'",
    "git commit -m \"$(cat <<'EOF'\nadd a nest\nEOF\n)\"",
    'gh pr create --title "Add a nest" --body "Adds a nest"',
    "gh pr create --body-file bad.md",
    "gh pr edit 3 --body Hi",
    'gh pr create --body "$(cat <<\'EOF\'\n## Hi\nAdds "a" nest\nEOF\n)"',
    'gh api repos/birds/nest/pulls -f title=Hi -f body="Adds a nest"',
    'gh api repos/birds/nest/pulls -f "body=Adds a nest"',
  ],
  undefined: [
    `git checkout -b fix/a && git commit -m "Add a nest" && git push -u origin fix/a && ${goodPr}`,
    `git commit -F msg.txt && git push && ${goodPr}`,
    'git commit -m "Add push notifications to main"',
    'git stash push -m "half done work"',
    "git stash push -- README.md package.json",
    "git config push.default current",
    "git push origin v1.0.0",
    "git tag v2.0.0 && git push origin v2.0.0",
    "git push origin --delete nest",
    "git push origin :nest",
    "git push -o ci.skip origin fix/nest",
    "(cd web && git push -u origin fix/nest)",
    "git push origin fix/nest # send it to main",
    "git commit --amend --no-edit && python -m pytest",
    'gh pr create --title "Fix the merge button"',
    'gh pr comment 3 --body "Ready to merge"',
    'gh pr list --search "merge conflict"',
    "gh api repos/birds/nest/pulls/12/merge",
    "gh api -X PUT repos/birds/nest/contents/a.md -f branch=fix/nest",
    "gh api repos/{owner}/{repo}/pulls/3/comments -f body=Done",
    "grep -rn 'gh pr merge' docs",
    'echo "gh pr merge 3"',
    "ls",
    "git push -u origin HEAD",
    "git push 2>&1 | tail -1",
    "git checkout -b fix/nest",
    'git checkout -b "$BRANCH"',
    "git branch -m old fix/nest",
    "git merge main",
    'git commit -m "Add a nest"',
    "git commit --amend --no-edit",
    goodPr,
    "gh pr create --body-file good.md",
    'gh pr create --body "$BODY"',
    `gh pr create --body "$(cat <<'EOF'\n${goodBody}\nEOF\n)"`,
    "gh pr view 12 --json mergeable",
    "gh pr list --state merged",
  ],
};
for (const [decision, commands] of Object.entries(decisions)) {
  for (const command of commands) {
    test(`decides ${decision} for ${JSON.stringify(command)}`, () => {
      assert.equal(String(decideOn(command)), decision);
    });
  }
}

test("checks what a push would send", () => {
  const push = "git push";
  assert.equal(decideOn(push, { unpushedTitles: () => ["oops"] }), "deny");
  assert.equal(decideOn(push, { branch: () => "nest" }), "deny");
  assert.equal(decideOn(push, { branch: () => "main" }), "ask");
});

test("ignores the title that an amend replaces", () => {
  const command = 'git commit --amend -m "Add a nest" && git push';
  const old = { unpushedTitles: () => ["oops"] };
  assert.equal(decideOn(command, old), undefined);
});

test("reads PowerShell's quotes", () => {
  const tool_input = {
    command: `gh pr create --title "Add a nest" --body @'\n${goodBody}\n'@`,
  };
  assert.equal(
    decide({ tool_name: "PowerShell", tool_input }, repo),
    undefined,
  );
  tool_input.command = "& 'C:\\gh.exe' pr `\n merge 3";
  const decision = decide({ tool_name: "PowerShell", tool_input }, repo);
  assert.equal(decision?.permissionDecision, "ask");
});

test("leaves a rule alone when it's off", () => {
  const off = (id) => ({
    settings: readSettings(JSON.stringify({ rules: { [id]: false } })),
  });
  assert.equal(decideOn("gh pr merge", off("ask-before-merge")), undefined);
  assert.equal(decideOn("git checkout -b x", off("branch-name")), undefined);
});

test("covers GitHub tools and Pebble's own files", () => {
  const cases = [
    ["mcp__github__merge_pull_request", {}, "ask"],
    ["mcp__github__create_pull_request", { body: "Hi" }, "deny"],
    ["mcp__github__create_pull_request", { body: goodBody }, undefined],
    ["mcp__github__create_pull_request", { head: "nest" }, "deny"],
    ["mcp__github__push_files", { branch: "main" }, "ask"],
    ["mcp__github__push_files", { branch: "fix/nest" }, undefined],
    [
      "mcp__github__add_reply_to_pull_request_comment",
      { body: "Hi" },
      undefined,
    ],
    ["Edit", { file_path: "C:\\nest\\pebble.json" }, "ask"],
    ["Write", { file_path: "/nest/.claude/hooks/pebble/hook.mjs" }, "ask"],
    ["Write", { file_path: "/nest/src/app.tsx" }, undefined],
  ];
  for (const [tool_name, tool_input, expected] of cases) {
    const decision = decide({ tool_name, tool_input }, repo);
    assert.equal(decision?.permissionDecision, expected, tool_name);
  }
});

function commit(folder, title) {
  const who = ["-c", "user.name=Robin", "-c", "user.email=robin@example.com"];
  const options = ["commit", "--quiet", "--allow-empty", "-m", title];
  execFileSync("git", ["-C", folder, ...who, ...options]);
}

function runHook(folder, input) {
  const hook = at("template/kit/.claude/hooks/pebble/hook.mjs");
  const { stdout } = spawnSync(process.execPath, [hook], {
    input: input && JSON.stringify({ cwd: folder, ...input }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: folder },
    encoding: "utf8",
  });
  return stdout && JSON.parse(stdout).hookSpecificOutput;
}

test("runs as a hook in a real repo", (t) => {
  const folder = makeRepo(t, {});
  execFileSync("git", ["-C", folder, "checkout", "--quiet", "-b", "fix/nest"]);
  commit(folder, "add a nest");
  const push = { tool_name: "Bash", tool_input: { command: "git push" } };
  const denied = runHook(folder, push);
  assert.equal(denied.permissionDecision, "deny");
  assert.match(denied.permissionDecisionReason, /set "commit-title" to false/);

  writeFileSync(
    join(folder, "pebble.json"),
    '{"rules":{"commit-title":false}}',
  );
  assert.equal(runHook(folder, push), "");
  assert.equal(runHook(folder).permissionDecision, "ask");
});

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
