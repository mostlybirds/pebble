import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { decide } from "./decide.mjs";
import { readSettings, settingsFile } from "./rules.mjs";

function read(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

// Git Bash writes C: as /c
function resolveFrom(folder, path) {
  const isWindows = process.platform === "win32";
  return resolve(
    folder,
    isWindows ? path.replace(/^\/([a-z])(?=\/|$)/i, "$1:/") : path,
  );
}

function openRepo(folder) {
  function git(...options) {
    try {
      const stdio = ["ignore", "pipe", "ignore"];
      const settings = { cwd: folder, encoding: "utf8", stdio };
      return execFileSync("git", options, settings).trim();
    } catch {
      return "";
    }
  }
  const root = process.env.CLAUDE_PROJECT_DIR ?? folder;
  return {
    settings: readSettings(read(join(root, settingsFile))),
    at: (path) => openRepo(resolveFrom(folder, path)),
    read: (file) => read(resolveFrom(folder, file)),
    branch: () => git("branch", "--show-current"),
    hasBranch: (name) =>
      Boolean(
        git("rev-parse", "--verify", `refs/heads/${name}`) ||
          git("rev-parse", "--verify", `refs/remotes/origin/${name}`),
      ),
    hasTag: (name) => Boolean(git("tag", "--list", name)),
    mainBranch: () =>
      git("symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(
        "origin/",
        "",
      ) || "main",
    unpushedTitles: () => {
      const range = ["HEAD", "--not", "--remotes"];
      const titles = git("log", "--no-merges", "--format=%s", ...range);
      return titles.split("\n").filter(Boolean);
    },
  };
}

function answer({ permissionDecision, reason }) {
  const hookSpecificOutput = {
    hookEventName: "PreToolUse",
    permissionDecision,
    permissionDecisionReason: reason,
  };
  console.log(JSON.stringify({ hookSpecificOutput }));
}

try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const decision = decide(input, openRepo(input.cwd ?? process.cwd()));
  if (decision) answer(decision);
} catch (error) {
  answer({
    permissionDecision: "ask",
    reason: `Pebble's hook couldn't check this: ${error.message}`,
  });
}
