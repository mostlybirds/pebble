import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export const freePlan = "GitHub's free plan only offers this on public repos";

export const noAccess =
  "Your GitHub account can't see this. Ask someone with admin access to the repo to run it";

export function escapeForGitHub(text) {
  return text
    .replaceAll("%", "%25")
    .replaceAll("\r", "%0D")
    .replaceAll("\n", "%0A");
}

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
  if (/^Upgrade to GitHub|plan does not support/.test(body?.message)) {
    return freePlan;
  }
  if (body?.status === "403" || body?.status === "404") return noAccess;
  return "GitHub didn't answer properly. Run this again in a few minutes";
}

export async function callGitHub(root, path, { method = "GET", body } = {}) {
  const options = {
    cwd: root,
    timeout: 30_000,
    maxBuffer: 2 ** 26,
    env: { ...process.env, GH_PROMPT_DISABLED: "1" },
  };
  const request = ["api", "--method", method, path];
  if (body) request.push("--input", "-");
  try {
    const answer = run("gh", request, options);
    answer.child.stdin?.on("error", () => {}).end(JSON.stringify(body) ?? "");
    const { stdout } = await answer;
    return { body: stdout.trim() ? JSON.parse(stdout) : {} };
  } catch (error) {
    const body = parse(error.stdout);
    return { message: body?.message ?? "", reason: explain(error, body) };
  }
}
