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

export async function readGitHub(askAt, path) {
  const repo = await askAt(path);
  if (!repo.body) return { reason: repo.reason };

  const {
    full_name: name,
    private: isPrivate,
    default_branch: branch,
    security_and_analysis: security,
  } = repo.body;
  const ask = (path) => askAt(`repos/${name}/${path}`);
  const [protection, actions, reports, people] = await Promise.all([
    readProtection(ask, branch),
    ask("actions/permissions"),
    ask("private-vulnerability-reporting"),
    ask("collaborators?per_page=100"),
  ]);
  return {
    name,
    branch,
    isPrivate,
    security,
    protection,
    actions,
    reports,
    people,
  };
}
