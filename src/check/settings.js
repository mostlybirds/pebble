import { noAccess } from "../github.js";
import {
  hidden,
  missing,
  notNeeded,
  notOffered,
  ok,
  unknown,
} from "./status.js";

export const isApp = ({ actor_type }) =>
  /^(?:Integration|DeployKey)$/.test(actor_type);

// Role 5 is a repo admin
export const isAdminInPrs = ({ actor_type, actor_id, bypass_mode }) =>
  bypass_mode === "pull_request" &&
  (actor_type === "OrganizationAdmin" ||
    (actor_type === "RepositoryRole" && actor_id === 5));

// Who can skip a ruleset
function readBypass(ruleset, allowed, isWelcome = () => true) {
  const mine = ruleset?.current_user_can_bypass;
  if (!mine) return "unknown";
  const people = (ruleset.bypass_actors ?? []).filter((actor) => !isApp(actor));
  if (!people.every(isWelcome)) return "someone";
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
  { types, isEnough, classicField, bypass = ["never"], isWelcome },
) {
  const { protection, branch } = github;
  if (!protection.isOffered) return notOffered("branch protection");

  const rules = protection.rules.filter(
    (rule) => types.includes(rule.type) && isEnough(rule.parameters),
  );
  const bypasses = rules.map(({ ruleset }) =>
    readBypass(ruleset, bypass, isWelcome),
  );
  const classic = protection.classic?.[classicField];
  const hasClassic = Boolean(classic) && isEnough(classic);
  const isStrict =
    protection.classic?.enforce_admins?.enabled && !hasAllowances(classic);
  if ((hasClassic && isStrict) || bypasses.includes("nobody")) return ok();
  if (bypasses.includes("hidden")) return hidden();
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

export function checkOwnerApproval(context) {
  return checkBranch(context, {
    types: ["pull_request"],
    bypass: ["never", "pull_requests_only", "pull_request"],
    isWelcome: isAdminInPrs,
    isEnough: (review) =>
      review?.required_approving_review_count > 0 &&
      Boolean(
        review.require_code_owner_review ?? review.require_code_owner_reviews,
      ) &&
      Boolean(
        review.dismiss_stale_reviews_on_push ?? review.dismiss_stale_reviews,
      ),
    classicField: "required_pull_request_reviews",
  });
}

export function checkIssues({ github }) {
  return github.hasIssues ? ok() : missing();
}

export function checkLicense({ github }) {
  if (github.isPrivate) return notNeeded("Only people you invite can see it.");
  return github.license ? ok() : missing();
}

export function checkWhoOpensPrs({ github }) {
  if (github.isPrivate) return notNeeded("Only people you invite can see it.");
  if (!github.whoOpensPrs) return unknown(noAccess);
  return github.whoOpensPrs === "collaborators_only" ? ok() : missing();
}

// GitHub's patterns, not regular expressions
function matchesTag(pattern, tag) {
  if (pattern === "~ALL") return true;
  const source = pattern
    .replace(/[.+^${}()|\\]/g, "\\$&")
    .replace(/\*\*\/?|\*|\?/g, (wildcard) => {
      if (wildcard === "?") return "[^/]";
      return wildcard === "*" ? "[^/]*" : ".*";
    });
  return new RegExp(`^${source}$`).test(`refs/tags/${tag}`);
}

function covers(ruleset, type, tag) {
  const { include = [], exclude = [] } = ruleset.conditions?.ref_name ?? {};
  return (
    ruleset.rules?.some((rule) => rule.type === type) &&
    include.some((pattern) => matchesTag(pattern, tag)) &&
    !exclude.some((pattern) => matchesTag(pattern, tag))
  );
}

export function checkTags({ github }) {
  const { names, rulesets, reason } = github.tags;
  if (names && !names.length) {
    return notNeeded("No release here has a tag that can move.");
  }
  if (!github.protection.isOffered) return notOffered("tag protection");
  if (!rulesets) return unknown(reason);

  const allows = (state) =>
    rulesets.filter((ruleset) =>
      state.includes(readBypass(ruleset, ["never"])),
    );
  const findLoose = (list) =>
    names.find((tag) =>
      ["update", "deletion"].some(
        (type) => !list.some((ruleset) => covers(ruleset, type, tag)),
      ),
    );
  if (!findLoose(allows(["nobody"]))) return ok();
  const loose = findLoose(allows(["nobody", "hidden"]));
  if (!loose) return hidden();
  if (reason) return unknown(reason);
  if (!findLoose(allows(["nobody", "hidden", "unknown"]))) {
    return unknown("GitHub didn't say who can skip the tag rules");
  }
  return missing(`People can move or delete the tag ${loose}.`);
}
