import { existsSync } from "node:fs";
import { join } from "node:path";
import { checkRules } from "../check/command.js";
import { readGitHub } from "../check/github.js";
import { rules } from "../check/rules.js";
import { isAdminInPrs, isApp, listPeople } from "../check/settings.js";
import { freePlan } from "../github.js";

// Kept apart by who can bypass
const onMain = {
  target: "branch",
  conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
  rules: [],
};
const strictRuleset = {
  start: { ...onMain, name: "Pebble", bypass_actors: [] },
  mayBypass: isApp,
};
const adminInPrs = {
  actor_id: 5,
  actor_type: "RepositoryRole",
  bypass_mode: "pull_request",
};
const reviewRuleset = {
  start: { ...onMain, name: "review", bypass_actors: [adminInPrs] },
  mayBypass: (actor) => isApp(actor) || isAdminInPrs(actor),
};
const checks = {
  "pebble / check": ".github/workflows/pebble.yml",
  app: ".github/workflows/app.yml",
};
const actionsApp = 15368;

async function call(github, path, change) {
  const { body, reason } = await github(path, change);
  if (reason) throw new Error(reason);
  return body;
}

function coversMain({ target, conditions }) {
  if (target === "tag") return false;
  const include = conditions?.ref_name?.include;
  return (
    !include ||
    include.some((ref) =>
      /^(?:~ALL|~DEFAULT_BRANCH|refs\/heads\/(?:main|master))$/.test(ref),
    )
  );
}

async function addRule(
  { github, repo },
  type,
  readParameters,
  { start, mayBypass } = strictRuleset,
) {
  const rulesets = await call(
    github,
    `${repo}/rulesets?per_page=100&includes_parents=false`,
  );
  const found = rulesets.find(({ name }) => name === start.name);
  const ruleset = found
    ? await call(github, `${repo}/rulesets/${found.id}`)
    : start;
  if (!coversMain(ruleset)) {
    throw new Error(
      `The ruleset called ${start.name} doesn't cover the main branch. Rename it, then run this again`,
    );
  }
  const old = ruleset.rules.find((rule) => rule.type === type);
  const rule = { type, parameters: readParameters(old?.parameters) };
  const { name, target, conditions, rules, bypass_actors = [] } = ruleset;
  const body = {
    name,
    target,
    conditions,
    enforcement: "active",
    bypass_actors: bypass_actors.filter(mayBypass),
    rules: [...rules.filter((other) => other !== old), rule],
  };
  await call(
    github,
    found ? `${repo}/rulesets/${found.id}` : `${repo}/rulesets`,
    {
      method: found ? "PUT" : "POST",
      body,
    },
  );
}

// A moving v1 stays free
const versionTag = /^v[^/]*\.[^/]*\.[^/]*$/;
const canProtectTags = ({ tags }) => tags.every((tag) => versionTag.test(tag));

async function protectTags(target) {
  const { github, repo } = target;
  if (!canProtectTags(target)) {
    throw new Error("Some release tags don't look like v1.2.3");
  }
  const name = "Pebble version tags";
  const rulesets = await call(
    github,
    `${repo}/rulesets?per_page=100&includes_parents=false`,
  );
  const found = rulesets.find((ruleset) => ruleset.name === name);
  const old = found && (await call(github, `${repo}/rulesets/${found.id}`));
  const include = ["refs/tags/v*.*.*"];
  const body = {
    name,
    target: "tag",
    enforcement: "active",
    conditions: { ref_name: { include, exclude: [] } },
    bypass_actors: (old?.bypass_actors ?? []).filter(isApp),
    rules: [{ type: "update" }, { type: "deletion" }],
  };
  await call(
    github,
    found ? `${repo}/rulesets/${found.id}` : `${repo}/rulesets`,
    { method: found ? "PUT" : "POST", body },
  );
}

// Never loosens what's there
const requireReview = (approvals) => (old) => ({
  dismiss_stale_reviews_on_push: false,
  require_code_owner_review: false,
  require_last_push_approval: false,
  required_review_thread_resolution: false,
  ...old,
  required_approving_review_count: Math.max(
    approvals,
    old?.required_approving_review_count ?? 0,
  ),
});

const requireOwner = (old) => ({
  ...requireReview(1)(old),
  require_code_owner_review: true,
  dismiss_stale_reviews_on_push: true,
});

const findChecks = ({ hasFile }) =>
  Object.keys(checks).filter((name) => hasFile(checks[name]));

function requireChecks(target) {
  const names = findChecks(target);
  return (old) => {
    const others = (old?.required_status_checks ?? []).filter(
      ({ context }) => !names.includes(context),
    );
    const ours = names.map((context) => ({
      context,
      integration_id: actionsApp,
    }));
    return {
      strict_required_status_checks_policy: false,
      ...old,
      required_status_checks: [...others, ...ours],
    };
  };
}

// Keyed by rule in check
export const turnOn = {
  "pull-requests": {
    change: () =>
      "Require a PR to change main, in the ruleset called Pebble. Only apps keep a bypass there",
    run: (target) => addRule(target, "pull_request", requireReview(0)),
  },
  "required-check": {
    change: (target) => {
      const names = findChecks(target);
      return names.length
        ? `Require ${names.join(" and ")} to pass, in the ruleset called Pebble. Only apps keep a bypass there`
        : undefined;
    },
    run: (target) =>
      addRule(target, "required_status_checks", requireChecks(target)),
  },
  approval: {
    change: () =>
      "Require 1 approval, in the ruleset called Pebble. Only apps keep a bypass there",
    run: (target) => addRule(target, "pull_request", requireReview(1)),
  },
  "pinned-actions": {
    change: () =>
      "Only run actions pinned to a full SHA. A workflow that uses a tag will stop working",
    run: async ({ github, repo }) => {
      const path = `${repo}/actions/permissions`;
      const { enabled, allowed_actions } = await call(github, path);
      const body = { enabled, allowed_actions, sha_pinning_required: true };
      await call(github, path, { method: "PUT", body });
    },
  },
  "push-protection": {
    change: () => "Turn on secret scanning and push protection",
    run: ({ github, repo }) => {
      const status = "enabled";
      const security_and_analysis = {
        secret_scanning: { status },
        secret_scanning_push_protection: { status },
      };
      const change = { method: "PATCH", body: { security_and_analysis } };
      return call(github, repo, change);
    },
  },
  "vulnerability-reports": {
    change: () => "Turn on private vulnerability reporting",
    run: ({ github, repo }) =>
      call(github, `${repo}/private-vulnerability-reporting`, {
        method: "PUT",
      }),
  },
  "version-tags": {
    change: (target) =>
      canProtectTags(target)
        ? "Stop everyone from moving or deleting tags like v1.2.3, in a ruleset called Pebble version tags. Only apps keep a bypass there"
        : undefined,
    run: protectTags,
  },
  issues: {
    change: () => "Turn on Issues",
    run: ({ github, repo }) =>
      call(github, repo, { method: "PATCH", body: { has_issues: true } }),
  },
  "owner-approval": {
    change: () =>
      "Require a code owner's approval, cleared by each new push, in the ruleset called review. If that's a new ruleset, admins can bypass it for PRs. Other people lose any bypass they have there",
    run: (target) =>
      addRule(target, "pull_request", requireOwner, reviewRuleset),
  },
  "collaborator-prs": {
    change: () => "Only let collaborators open PRs",
    run: ({ github, repo }) =>
      call(github, repo, {
        method: "PATCH",
        body: { pull_request_creation_policy: "collaborators_only" },
      }),
  },
};

export const turnOnPages = ({ github, repo }) =>
  call(github, `${repo}/pages`, {
    method: "POST",
    body: { build_type: "workflow" },
  });

export const startDeploy = ({ github, repo }) =>
  call(github, `${repo}/actions/workflows/app.yml/dispatches`, {
    method: "POST",
    body: { ref: "main" },
  });

export const addWebsite = async ({ github, repo }) => {
  const { html_url } = await call(github, `${repo}/pages`);
  const body = { homepage: html_url };
  await call(github, repo, { method: "PATCH", body });
};

export async function offerSettings(root, repo, { github, prompt }) {
  const state = await readGitHub(github, repo);
  if (state.reason) throw new Error(`${state.reason}.`);
  const ids = rules
    .filter(({ id, isOptional }) => turnOn[id] && !isOptional)
    .map(({ id }) => id);
  const found = checkRules({ github: state }, [], ids);
  const hasFile = (path) => existsSync(join(root, path));
  const target = {
    github,
    repo: `repos/${state.name}`,
    hasFile,
    tags: state.tags.names ?? [],
  };

  for (const { rule, status, detail, setting } of found) {
    if (status === "unknown") prompt.say(`\n${rule.name}: ${detail}.`);
    if (status === "notOffered") {
      prompt.say(
        `\n${rule.name}: GitHub's free plan only offers ${setting} on public repos.`,
      );
    }
    if (status !== "missing") continue;
    prompt.say(`\n${rule.name}\n${detail ? `${detail} ` : ""}${rule.why}`);
    if (rule.id === "approval") {
      const names = listPeople(state).map(({ login }) => login);
      prompt.say(
        `These accounts can change this repo: ${names.join(", ")}. GitHub won't let you approve your own PRs, so yours would wait for one of the others.`,
      );
    }
    if (!(await prompt.confirm("Turn this on?"))) continue;
    try {
      await turnOn[rule.id].run(target);
      prompt.say("It's on.");
    } catch (error) {
      prompt.say(
        `It didn't turn on. ${error.message}.${error.message === freePlan ? "" : `\n${rule.fix}`}`,
      );
    }
  }
}
