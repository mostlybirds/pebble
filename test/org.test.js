import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { runOrg } from "../src/org/command.js";
import { makeFolder, makeRepo } from "./helpers/repo.js";

const extras = [
  "issues",
  "license",
  "code-owners",
  "owner-approval",
  "collaborator-prs",
];
const covered = { rule: "approval", reason: "owner-approval covers it" };
const goodSettings = {
  organization: "birds",
  rules: extras,
  exceptions: [covered],
};

const goodFiles = {
  "CLAUDE.md": "# Birds\n",
  ".claude/settings.json": '{"permissions":{"ask":["Bash(gh pr merge *)"]}}',
  ".github/CODEOWNERS": "* @robin\n",
  ".github/workflows/pebble.yml": "name: Pebble\n",
};

const upgrade = {
  message: "Upgrade to GitHub Pro or make this repository public.",
  reason: "GitHub's free plan only offers this on public repos",
};
const review = {
  required_approving_review_count: 1,
  require_code_owner_review: true,
  dismiss_stale_reviews_on_push: true,
};
const adminsInPrs = [
  { actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "pull_request" },
];

// GitHub, with settings that change
function fakeOrg(repos) {
  const sent = [];
  const state = Object.fromEntries(
    repos.map(({ name, isPrivate = false, isArchived = false, ...changes }) => [
      name,
      {
        repo: {
          name,
          full_name: `birds/${name}`,
          private: isPrivate,
          archived: isArchived,
          default_branch: "main",
          has_issues: true,
          license: { spdx_id: "MIT" },
          pull_request_creation_policy: "collaborators_only",
          security_and_analysis: {
            secret_scanning_push_protection: { status: "enabled" },
          },
          ...changes,
        },
        actions: {
          enabled: true,
          allowed_actions: "all",
          sha_pinning_required: true,
        },
        reports: { enabled: true },
        releases: [],
        rulesets: [
          {
            id: 1,
            name: "Pebble",
            target: "branch",
            enforcement: "active",
            bypass_actors: [],
            rules: [
              {
                type: "required_status_checks",
                parameters: {
                  required_status_checks: [{ context: "pebble / check" }],
                },
              },
            ],
          },
          {
            id: 2,
            name: "review",
            target: "branch",
            enforcement: "active",
            bypass_actors: adminsInPrs,
            rules: [{ type: "pull_request", parameters: review }],
          },
        ],
      },
    ]),
  );

  function write(nest, rest, body) {
    if (!rest) Object.assign(nest.repo, body);
    if (rest === "actions/permissions") Object.assign(nest.actions, body);
    if (rest === "private-vulnerability-reporting") nest.reports.enabled = true;
    if (rest === "rulesets") {
      nest.rulesets.push({ ...body, id: nest.rulesets.length + 1 });
    }
    const id = /^rulesets\/(\d+)$/.exec(rest)?.[1];
    if (id) Object.assign(nest.rulesets[id - 1], body);
    return {};
  }

  function read(nest, rest) {
    const person = { type: "User", permissions: { push: true } };
    const id = /^rulesets\/(\d+)$/.exec(rest)?.[1];
    if (id) {
      const ruleset = nest.rulesets[id - 1];
      const mode = ruleset.bypass_actors.length
        ? "pull_requests_only"
        : "never";
      const { bypass_actors, ...visible } = ruleset;
      return {
        ...(nest.isReadOnly ? visible : ruleset),
        current_user_can_bypass: mode,
      };
    }
    return {
      "": nest.repo,
      "actions/permissions": nest.actions,
      "private-vulnerability-reporting": nest.reports,
      "collaborators?per_page=100": [person, person],
      "releases?per_page=100": nest.releases,
      "rulesets?per_page=100": nest.rulesets,
      "rulesets?per_page=100&includes_parents=false": nest.rulesets,
      "rules/branches/main?per_page=100": nest.rulesets.flatMap((ruleset) =>
        ruleset.rules.map((rule) => ({ ...rule, ruleset_id: ruleset.id })),
      ),
    }[rest];
  }

  async function github(path, { method = "GET", body } = {}) {
    const page = /^orgs\/birds\/repos\?per_page=100&page=(\d+)$/.exec(path);
    if (page) {
      const all = Object.values(state).map(({ repo }) => repo);
      return { body: all.slice((page[1] - 1) * 100, page[1] * 100) };
    }
    if (
      path === "user/repos?affiliation=owner,collaborator&per_page=100&page=1"
    ) {
      const mine = Object.values(state).map(({ repo }) => ({
        ...repo,
        owner: { login: "Birds" },
      }));
      const theirs = { name: "cave", owner: { login: "bats" } };
      return { body: [theirs, ...mine] };
    }
    const [, name, rest = ""] = /^repos\/birds\/([^/]+)\/?(.*)$/.exec(path);
    const nest = state[name];
    if (method !== "GET") {
      sent.push(`${method} ${name}/${rest}`);
      return { body: write(nest, rest, body) };
    }
    if (rest.endsWith("/protection")) {
      return nest.repo.private
        ? upgrade
        : { message: "Branch not protected", reason: "x" };
    }
    if (nest.repo.private && /^rule/.test(rest)) return upgrade;
    const answer = read(nest, rest);
    assert.ok(answer, `asked for ${path}`);
    return { body: answer };
  }
  return { github, sent, state };
}

function makeSource(t, files) {
  const folder = makeRepo(t, files);
  const who = ["-c", "user.name=Robin", "-c", "user.email=robin@example.com"];
  execFileSync("git", ["-C", folder, "add", "--all"]);
  const commit = ["commit", "--quiet", "--no-verify", "-m", "Birds"];
  // Cleanup changes files mid-copy
  const still = ["-c", "maintenance.auto=false", "-c", "gc.auto=0"];
  execFileSync("git", ["-C", folder, ...who, ...still, ...commit]);
  return folder;
}

const good = makeSource({ after }, goodFiles);

function setUp(t, repos, { settings = goodSettings, files = {} } = {}) {
  const root = makeFolder(t);
  writeFileSync(join(root, "pebble-org.json"), JSON.stringify(settings));
  const org = fakeOrg(repos);
  const copy = async (name, folder) => {
    const own = files[name.split("/")[1]];
    if (own === null) throw new Error(`Can't clone ${name}`);
    cpSync(own ? makeSource(t, own) : good, folder, { recursive: true });
  };

  async function run({ answer, ...options } = {}) {
    const output = [];
    const errors = t.mock.method(console, "error", () => {});
    const prompt = {
      say: (text) => output.push(text),
      confirm: async (question) => {
        output.push(question);
        return answer;
      },
      close: () => {},
    };
    const status = await runOrg({
      root,
      github: org.github,
      copy,
      say: (text) => output.push(text),
      isPublic: true,
      prompt,
      ...options,
    });
    const said = errors.mock.calls.map((call) => call.arguments[0]);
    errors.mock.restore();
    return { status, output: [...output, ...said].join("\n") };
  }
  return { run, ...org };
}

test("passes when every repo follows the rules", async (t) => {
  const { run } = setUp(t, [{ name: "nest" }, { name: "egg" }]);
  const { status, output } = await run();
  assert.equal(status, 0, output);
  assert.match(output, /Repos checked: 2\. In place: 2\. Need a fix: 0\./);
  assert.match(output, /approval \(every repo\): owner-approval covers it/);
});

test("says which rule drifted, where and how to fix it", async (t) => {
  const { run } = setUp(t, [{ name: "nest" }, { name: "egg", license: null }]);
  const { status, output } = await run();
  assert.equal(status, 1);
  assert.match(
    output,
    /## birds\/egg\n\n- \[ \] \*\*The repo has a license\*\* \(license\)\n {2}- Why: .+\n {2}- Fix: Commit a LICENSE/,
  );
  assert.match(output, /- \[x\] birds\/nest/);
});

test("finds each of the organization's own rules", async (t) => {
  const { run, state } = setUp(
    t,
    [
      {
        name: "nest",
        has_issues: false,
        license: null,
        pull_request_creation_policy: "all",
      },
    ],
    { files: { nest: { ...goodFiles, ".github/CODEOWNERS": "# None\n" } } },
  );
  state.nest.rulesets[1].rules[0].parameters = {
    ...review,
    dismiss_stale_reviews_on_push: false,
  };
  const { output } = await run();
  for (const id of extras) assert.ok(output.includes(`(${id})`), id);
});

test("skips a rule with an exception, only where it says", async (t) => {
  const repos = [
    { name: "nest", license: null },
    { name: "egg", license: null },
  ];
  const exception = { rule: "license", repo: "nest", reason: "Only art" };
  const settings = { ...goodSettings, exceptions: [covered, exception] };
  const { status, output } = await setUp(t, repos, { settings }).run();
  assert.equal(status, 1);
  assert.match(output, /- \[x\] birds\/nest/);
  assert.match(output, /## birds\/egg/);
  assert.match(output, /license \(nest\): Only art/);
});

const secret = {
  name: "secret-owl",
  isPrivate: true,
  license: null,
  security_and_analysis: null,
};

test("passes a private repo without exceptions", async (t) => {
  const { status, output } = await setUp(t, [secret]).run();
  assert.equal(status, 0, output);
  assert.doesNotMatch(output, /owl/);
  assert.match(output, /- \[x\] Private repo 1/);
});

test("never names a private repo in public", async (t) => {
  const files = { "secret-owl": { "CLAUDE.md": "Read @~/owl.md\n" } };
  const { run } = setUp(t, [secret, { name: "nest" }], { files });
  const { status, output } = await run();
  assert.equal(status, 1);
  assert.match(output, /## Private repo 1\n\n- \[ \] \*\*Claude gets/);
  assert.doesNotMatch(output, /owl/);
  const mine = await run({ isPublic: false });
  assert.match(mine.output, /## birds\/secret-owl/);

  const lost = setUp(t, [secret], { files: { "secret-owl": null } });
  const broken = await lost.run();
  assert.equal(broken.status, 1);
  assert.doesNotMatch(broken.output, /owl/);

  const exception = { rule: "issues", repo: "secret-owl", reason: "Shh" };
  const settings = { ...goodSettings, exceptions: [exception] };
  const named = await setUp(t, [secret], { settings }).run();
  assert.equal(named.status, 1);
  assert.match(named.output, /Exception 1 .* isn't a public one/);
  assert.doesNotMatch(named.output, /owl/);
});

test("fails when it can't see a setting", async (t) => {
  const { run } = setUp(t, [{ name: "nest", security_and_analysis: null }]);
  const { status, output } = await run();
  assert.equal(status, 1);
  assert.match(output, /password or key\*\*: Your GitHub account can't see/);
});

test("checks every page and leaves out archived repos", async (t) => {
  const repos = Array.from({ length: 101 }, (_, index) => ({
    name: `nest-${index}`,
    isArchived: index < 99,
  }));
  const { output } = await setUp(t, repos).run();
  assert.match(output, /Repos checked: 2\./);
});

const drifted = {
  name: "nest",
  has_issues: false,
  license: null,
  pull_request_creation_policy: "all",
  security_and_analysis: {
    secret_scanning_push_protection: { status: "disabled" },
  },
};

test("shows every change, then makes them once", async (t) => {
  const { run, sent, state } = setUp(t, [drifted, { name: "egg" }]);
  state.nest.rulesets.length = 0;
  state.nest.actions.sha_pinning_required = false;
  state.nest.reports.enabled = false;
  state.nest.releases.push({ tag_name: "v1.2.0" });
  const fix = { wantsFix: true, isPublic: false };

  const refused = await run({ ...fix, answer: false });
  assert.equal(refused.status, 1);
  assert.match(refused.output, /birds\/nest\n- Require a PR/);
  assert.match(
    refused.output,
    /can't fix these.+\n\nbirds\/nest\n- The repo has a license/,
  );
  assert.match(refused.output, /Make these changes\? \(9\)/);
  assert.deepEqual(sent, []);

  await run({ ...fix, answer: true });
  assert.equal(sent.length, 9);
  assert.ok(sent.every((change) => change.includes(" nest/")));
  const [strict, tags, approvals] = state.nest.rulesets;
  assert.deepEqual(tags.conditions.ref_name.include, ["refs/tags/v*.*.*"]);
  assert.deepEqual(strict.bypass_actors, []);
  assert.equal(approvals.name, "review");
  assert.deepEqual(approvals.bypass_actors, adminsInPrs);
  assert.deepEqual(state.nest.actions, {
    enabled: true,
    allowed_actions: "all",
    sha_pinning_required: true,
  });

  state.nest.repo.license = { spdx_id: "MIT" };
  const again = await run({ ...fix, answer: true });
  assert.equal(again.status, 0, again.output);
  assert.match(again.output, /no GitHub settings to change/);
  assert.equal(sent.length, 9);
  assert.equal((await run()).status, 0);
});

test("won't require a check the repo doesn't have", async (t) => {
  const files = { ...goodFiles };
  delete files[".github/workflows/pebble.yml"];
  const { run, sent, state } = setUp(t, [{ name: "nest" }], {
    files: { nest: files },
  });
  state.nest.rulesets[0].rules = [];
  const options = { wantsFix: true, isPublic: false, answer: true };
  const { status, output } = await run(options);
  assert.equal(status, 1);
  assert.match(output, /can't fix these[\s\S]+until a check passes/);
  assert.deepEqual(sent, []);
});

test("never fixes from a workflow", async (t) => {
  const { run, sent } = setUp(t, [drifted]);
  const { status } = await run({ wantsFix: true, answer: true });
  assert.equal(status, 1);
  assert.deepEqual(sent, []);
});

const badSettings = {
  "no organization": [{}, /needs one name/],
  "an organization and an account": [
    { organization: "birds", account: "robin" },
    /needs one name/,
  ],
  "an unknown rule": [
    { organization: "birds", rules: ["eggs"] },
    /doesn't know/,
  ],
  "an exception without a reason": [
    { organization: "birds", exceptions: [{ rule: "license" }] },
    /exception 1: it needs a reason/,
  ],
  "an exception to an unknown rule": [
    { organization: "birds", exceptions: [{ rule: "eggs", reason: "x" }] },
    /exception 1: Pebble has no rule/,
  ],
};
for (const [name, [settings, expected]] of Object.entries(badSettings)) {
  test(`rejects settings with ${name}`, async (t) => {
    const { status, output } = await setUp(t, [], { settings }).run();
    assert.equal(status, 1);
    assert.match(output, expected);
  });
}

const looseReviews = {
  "no approval": { required_approving_review_count: 0 },
  "anyone's approval": { require_code_owner_review: false },
  "an approval that outlives a push": { dismiss_stale_reviews_on_push: false },
};
for (const [name, change] of Object.entries(looseReviews)) {
  test(`isn't fooled by ${name}`, async (t) => {
    const { run, state } = setUp(t, [{ name: "nest" }]);
    state.nest.rulesets[1].rules[0].parameters = { ...review, ...change };
    assert.match((await run()).output, /\(owner-approval\)/);
  });
}

const [adminInPrs] = adminsInPrs;
const otherBypasses = {
  "people with write access": { ...adminInPrs, actor_id: 4 },
  "one person": { ...adminInPrs, actor_type: "User" },
  "admins at any time": { ...adminInPrs, bypass_mode: "always" },
};
for (const [name, actor] of Object.entries(otherBypasses)) {
  test(`finds an approval that ${name} can bypass, and fixes it`, async (t) => {
    const { run, state } = setUp(t, [{ name: "nest" }]);
    const robot = { actor_type: "Integration", actor_id: 9 };
    state.nest.rulesets[1].bypass_actors = [adminInPrs, robot, actor];
    assert.match((await run()).output, /\(owner-approval\)/);
    await run({ wantsFix: true, isPublic: false, answer: true });
    assert.deepEqual(state.nest.rulesets[1].bypass_actors, [adminInPrs, robot]);
    assert.equal((await run()).status, 0);
  });
}

test("never loosens a review ruleset", async (t) => {
  const { run, state } = setUp(t, [{ name: "nest" }]);
  const ruleset = state.nest.rulesets[1];
  ruleset.bypass_actors = [];
  ruleset.rules[0].parameters = {
    ...review,
    required_approving_review_count: 2,
    dismiss_stale_reviews_on_push: false,
  };
  await run({ wantsFix: true, isPublic: false, answer: true });
  assert.deepEqual(ruleset.bypass_actors, []);
  assert.deepEqual(ruleset.rules[0].parameters, {
    ...review,
    required_approving_review_count: 2,
    required_review_thread_resolution: false,
    require_last_push_approval: false,
  });
});

test("leaves a ruleset for another branch alone", async (t) => {
  const { run, sent, state } = setUp(t, [{ name: "nest" }]);
  const ruleset = state.nest.rulesets[1];
  ruleset.conditions = { ref_name: { include: ["refs/heads/release/*"] } };
  ruleset.rules[0].parameters = {};
  const options = { wantsFix: true, isPublic: false, answer: true };
  const { status, output } = await run(options);
  assert.equal(status, 1);
  assert.match(output, /Not done: birds\/nest, owner-approval\..+Rename it/);
  assert.deepEqual(sent, []);
});

test("says when it can't see who else can bypass a rule", async (t) => {
  const { run, state } = setUp(t, [{ name: "nest" }]);
  assert.doesNotMatch((await run()).output, /Not checked/);
  state.nest.isReadOnly = true;
  const { status, output } = await run();
  assert.equal(status, 0, output);
  assert.match(output, /Who can bypass the branch and tag rules/);
});

test("needs a line that covers every file", async (t) => {
  const { run } = setUp(t, [{ name: "nest" }], {
    files: { nest: { ...goodFiles, ".github/CODEOWNERS": "* nobody\n" } },
  });
  assert.match((await run()).output, /doesn't have a line that covers/);
});

test("hides private names whenever it runs in a workflow", async (t) => {
  const { run } = setUp(t, [secret]);
  const before = process.env.GITHUB_ACTIONS;
  t.after(() => {
    if (before === undefined) delete process.env.GITHUB_ACTIONS;
    else process.env.GITHUB_ACTIONS = before;
  });
  process.env.GITHUB_ACTIONS = "true";
  assert.doesNotMatch((await run({ isPublic: undefined })).output, /owl/);
  delete process.env.GITHUB_ACTIONS;
  assert.match((await run({ isPublic: undefined })).output, /owl/);
});

test("fails when GitHub refuses the list or a change", async (t) => {
  const { run, github } = setUp(t, [drifted]);
  const list = await run({ github: async () => ({ reason: "Sign in" }) });
  assert.equal(list.status, 1);
  assert.match(list.output, /Sign in\./);
  const { status, output } = await run({
    wantsFix: true,
    isPublic: false,
    answer: true,
    github: async (path, change) =>
      change ? { reason: "Not allowed" } : github(path),
  });
  assert.equal(status, 1);
  assert.match(output, /Not done: birds\/nest, issues\. Not allowed/);
});

test("keeps a release app when it fixes the version tags", async (t) => {
  const { run, state } = setUp(t, [{ name: "nest" }]);
  const key = { actor_type: "DeployKey", bypass_mode: "always" };
  state.nest.releases.push({ tag_name: "v1.2.0" });
  state.nest.rulesets.push({
    id: 3,
    name: "Pebble version tags",
    target: "tag",
    enforcement: "disabled",
    bypass_actors: [key, { ...key, actor_type: "User" }],
    rules: [],
  });
  await run({ wantsFix: true, isPublic: false, answer: true });
  assert.deepEqual(state.nest.rulesets[2].bypass_actors, [key]);
  assert.equal(state.nest.rulesets[2].enforcement, "active");
});

test("checks a personal account's own repos", async (t) => {
  const { organization, ...rest } = goodSettings;
  const settings = { ...rest, account: organization };
  const { run } = setUp(t, [{ name: "nest" }, secret], { settings });
  const { status, output } = await run();
  assert.equal(status, 0, output);
  assert.match(output, /Repos checked: 2\./);
  assert.doesNotMatch(output, /cave|owl/);
});
