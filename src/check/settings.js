import { noAccess } from "../github.js";
import { missing, notNeeded, notOffered, ok, unknown } from "./status.js";

// Who can skip a ruleset
function readBypass(ruleset, allowed) {
  const mine = ruleset?.current_user_can_bypass;
  if (!mine) return "unknown";
  const people = (ruleset.bypass_actors ?? []).filter(
    ({ actor_type }) => !/^(?:Integration|DeployKey)$/.test(actor_type),
  );
  const modes = [mine, ...people.map(({ bypass_mode }) => bypass_mode)];
  if (!modes.every((mode) => allowed.includes(mode))) return "someone";
  return ruleset.bypass_actors ? "nobody" : "hidden";
}

function hasAllowances(reviews) {
  const { users = [], teams = [] } =
    reviews?.bypass_pull_request_allowances ?? {};
  return users.length + teams.length > 0;
}

export function checkBranch(
  { github },
  { types, isEnough, classicField, bypass = ["never"] },
) {
  const { protection, branch } = github;
  if (!protection.isOffered) return notOffered("branch protection");

  const rules = protection.rules.filter(
    (rule) => types.includes(rule.type) && isEnough(rule.parameters),
  );
  const bypasses = rules.map(({ ruleset }) => readBypass(ruleset, bypass));
  const classic = protection.classic?.[classicField];
  const hasClassic = Boolean(classic) && isEnough(classic);
  const isStrict =
    protection.classic?.enforce_admins?.enabled && !hasAllowances(classic);
  if ((hasClassic && isStrict) || bypasses.includes("nobody")) return ok();
  if (bypasses.includes("hidden")) {
    return ok("for you. Only an admin can see who else can skip it");
  }
  if (bypasses.includes("unknown")) {
    return unknown(`GitHub didn't say who can skip the rule on ${branch}`);
  }
  if (rules.length || hasClassic) {
    return missing(
      `There's a rule on ${branch}, but some people can skip it. Claude can too when it uses their access.`,
    );
  }
  return protection.reason ? unknown(protection.reason) : missing();
}

export function hasChecks(parameters) {
  const { required_status_checks, checks, contexts, workflows } =
    parameters ?? {};
  return [required_status_checks, checks, contexts, workflows].some(
    (list) => list?.length > 0,
  );
}

export const listPeople = ({ people }) =>
  (people.body ?? []).filter(
    ({ type, permissions }) => type !== "Bot" && permissions?.push,
  );

export function checkApproval(context) {
  const { github } = context;
  if (!github.protection.isOffered) return notOffered("branch protection");
  if (!github.people.body) return unknown(github.people.reason);

  if (listPeople(github).length < 2) {
    return notNeeded(
      "Only one person can change this repo, so nobody else could approve a PR.",
    );
  }
  return checkBranch(context, {
    types: ["pull_request"],
    isEnough: (parameters) => parameters?.required_approving_review_count > 0,
    classicField: "required_pull_request_reviews",
  });
}

export function checkPinning({ github }) {
  const { body, reason } = github.actions;
  if (!body) return unknown(reason);
  if (!body.enabled) return notNeeded("GitHub Actions is off in this repo.");
  return body.sha_pinning_required ? ok() : missing();
}

export function checkPushProtection({ github }) {
  const status = github.security?.secret_scanning_push_protection?.status;
  if (status === "enabled") return ok();
  if (github.isPrivate) return notOffered("push protection");
  return status ? missing() : unknown(noAccess);
}

export function checkReports({ github }) {
  if (github.isPrivate) return notOffered("private vulnerability reports");
  if (!github.reports.body) return unknown(github.reports.reason);
  return github.reports.body.enabled ? ok() : missing();
}
