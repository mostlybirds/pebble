import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { git } from "../git.js";

const run = promisify(execFile);

export const noAccess =
  "Your GitHub account can't see this. Ask someone with admin access to the repo to run it";

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function explain(error, body) {
  if (error.code === "ENOENT") {
    return "GitHub's command line tool isn't installed. Get it from https://cli.github.com, then run this again";
  }
  if (error.code === 4 || body?.status === "401") {
    return "GitHub's command line tool isn't signed in. Run gh auth login, then run this again";
  }
  if (/no git remotes|none of the git remotes/.test(error.stderr)) {
    return "This repo isn't connected to GitHub";
  }
  if (/rate limit/i.test(body?.message)) {
    return "GitHub is limiting your requests. Run this again in an hour";
  }
  if (body?.status === "403" || body?.status === "404") return noAccess;
  return "GitHub didn't answer properly. Run this again in a few minutes";
}

// Only ever reads
export async function askGitHub(root, path) {
  const options = {
    cwd: root,
    timeout: 30_000,
    maxBuffer: 2 ** 26,
    env: { ...process.env, GH_PROMPT_DISABLED: "1" },
  };
  try {
    const request = ["api", "--method", "GET", path];
    const { stdout } = await run("gh", request, options);
    return { body: JSON.parse(stdout) };
  } catch (error) {
    const body = parse(error.stdout);
    return { message: body?.message ?? "", reason: explain(error, body) };
  }
}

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
