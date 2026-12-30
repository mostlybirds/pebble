import { existsSync } from "node:fs";
import { join } from "node:path";
import { checkRules } from "../check/command.js";
import { readGitHub } from "../check/github.js";
import { listPeople } from "../check/settings.js";
import { freePlan } from "../github.js";

const rulesetName = "Pebble";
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

async function addRule(github, repo, type, readParameters) {
  const rulesets = await call(
    github,
    `${repo}/rulesets?per_page=100&includes_parents=false`,
  );
  const found = rulesets.find(({ name }) => name === rulesetName);
  const ruleset = found
    ? await call(github, `${repo}/rulesets/${found.id}`)
    : {
        name: rulesetName,
        target: "branch",
        conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
        rules: [],
      };
  const old = ruleset.rules.find((rule) => rule.type === type);
  const rule = { type, parameters: readParameters(old?.parameters) };
  const { name, target, conditions, rules } = ruleset;
  const body = {
    name,
    target,
    conditions,
    enforcement: "active",
    bypass_actors: [],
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

function requireChecks(root) {
  const names = Object.keys(checks).filter((name) =>
    existsSync(join(root, checks[name])),
  );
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
const turnOn = {
  "pull-requests": ({ github, repo }) =>
    addRule(github, repo, "pull_request", requireReview(0)),
  "required-check": ({ github, repo, root }) =>
    addRule(github, repo, "required_status_checks", requireChecks(root)),
  approval: ({ github, repo }) =>
    addRule(github, repo, "pull_request", requireReview(1)),
  "pinned-actions": async ({ github, repo }) => {
    const path = `${repo}/actions/permissions`;
    const { enabled, allowed_actions } = await call(github, path);
    const body = { enabled, allowed_actions, sha_pinning_required: true };
    await call(github, path, { method: "PUT", body });
  },
  "push-protection": ({ github, repo }) => {
    const status = "enabled";
    const security_and_analysis = {
      secret_scanning: { status },
      secret_scanning_push_protection: { status },
    };
    const change = { method: "PATCH", body: { security_and_analysis } };
    return call(github, repo, change);
  },
  "vulnerability-reports": ({ github, repo }) =>
    call(github, `${repo}/private-vulnerability-reporting`, { method: "PUT" }),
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
  const found = checkRules({ github: state }, [], Object.keys(turnOn));
  const target = { github, repo: `repos/${state.name}`, root };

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
      await turnOn[rule.id](target);
      prompt.say("It's on.");
    } catch (error) {
      prompt.say(
        `It didn't turn on. ${error.message}.${error.message === freePlan ? "" : `\n${rule.fix}`}`,
      );
    }
  }
}
