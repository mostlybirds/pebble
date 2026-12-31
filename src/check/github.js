import { git } from "../git.js";

// This clone, not its parent
export function repoPath(root) {
  try {
    const url = git("-C", root, "remote", "get-url", "origin").trim();
    const name = /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url)?.[1];
    if (name) return `repos/${name}`;
  } catch {}
  return "repos/{owner}/{repo}";
}

// Rules on the default branch
async function readProtection(ask, branch) {
  const name = encodeURIComponent(branch);
  const [rules, classic] = await Promise.all([
    ask(`rules/branches/${name}?per_page=100`),
    ask(`branches/${name}/protection`),
  ]);
  if (rules.message?.startsWith("Upgrade to GitHub")) {
    return { isOffered: false };
  }

  const found = rules.body ?? [];
  const ids = [...new Set(found.map((rule) => rule.ruleset_id))];
  const rulesets = await Promise.all(ids.map((id) => ask(`rulesets/${id}`)));
  const byId = new Map(rulesets.map(({ body }, index) => [ids[index], body]));
  const hasNoClassic = classic.message === "Branch not protected";
  return {
    isOffered: true,
    rules: found.map((rule) => ({
      ...rule,
      ruleset: byId.get(rule.ruleset_id),
    })),
    classic: classic.body,
    reason: rules.reason ?? (hasNoClassic ? undefined : classic.reason),
  };
}

// Rulesets for release tags
async function readTags(ask) {
  const releases = await ask("releases?per_page=100");
  if (!releases.body) return { reason: releases.reason };
  const names = releases.body
    .filter(({ draft, immutable }) => !draft && !immutable)
    .map(({ tag_name }) => tag_name);
  if (!names.length) return { names };

  const list = await ask("rulesets?per_page=100");
  if (!list.body) return { names, reason: list.reason };
  const active = list.body.filter(
    ({ target, enforcement }) => target === "tag" && enforcement === "active",
  );
  const rulesets = await Promise.all(
    active.map(({ id }) => ask(`rulesets/${id}`)),
  );
  return {
    names,
    rulesets: rulesets.flatMap(({ body }) => body ?? []),
    reason: rulesets.find(({ reason }) => reason)?.reason,
  };
}

export async function readGitHub(askAt, path) {
  const repo = await askAt(path);
  if (!repo.body) return { reason: repo.reason };

  const {
    full_name: name,
    private: isPrivate,
    default_branch: branch,
    security_and_analysis: security,
    has_issues: hasIssues,
    license,
    pull_request_creation_policy: whoOpensPrs,
  } = repo.body;
  const ask = (path) => askAt(`repos/${name}/${path}`);
  const [protection, actions, reports, people, tags] = await Promise.all([
    readProtection(ask, branch),
    ask("actions/permissions"),
    ask("private-vulnerability-reporting"),
    ask("collaborators?per_page=100"),
    readTags(ask),
  ]);
  return {
    name,
    branch,
    isPrivate,
    security,
    hasIssues,
    license,
    whoOpensPrs,
    protection,
    actions,
    reports,
    people,
    tags,
  };
}
