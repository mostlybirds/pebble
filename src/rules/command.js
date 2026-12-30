import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  branchProblem,
  openerProblem,
  readSettings,
  settingsFile,
  titleProblem,
  withSwitch,
} from "../../template/kit/.claude/hooks/pebble/rules.mjs";
import { runComments } from "../comments/command.js";
import { findRepo, git } from "../git.js";
import { escapeForGitHub } from "../github.js";

const updaters = ["dependabot[bot]", "renovate[bot]"];

function tryGit(...options) {
  try {
    return git(...options).trim();
  } catch {
    return "";
  }
}

function readPullRequest() {
  const path = process.env.GITHUB_EVENT_PATH;
  return path && JSON.parse(readFileSync(path, "utf8")).pull_request;
}

function titlesIn(...range) {
  const titles = tryGit("log", "--no-merges", "--format=%s", ...range);
  return titles.split("\n").filter(Boolean);
}

// GitHub checks out a merge
function readChange() {
  const pr = readPullRequest();
  if (pr) {
    const isMerge = tryGit("rev-parse", "--verify", "HEAD^2");
    const range = isMerge ? "HEAD^1..HEAD^2" : `${pr.base.sha}..${pr.head.sha}`;
    return {
      isByBot: updaters.includes(pr.user.login),
      branch: pr.head.ref,
      titles: [...titlesIn(range), pr.title],
      body: pr.body ?? "",
    };
  }
  if (process.env.GITHUB_ACTIONS) return undefined;
  const branch = tryGit("branch", "--show-current");
  return { branch, titles: titlesIn("HEAD", "--not", "--remotes") };
}

export function findProblems({ branch, titles, body, isByBot }, isOn) {
  if (isByBot) return [];
  const found = [
    ["branch-name", branch && branchProblem(branch)],
    ...titles.map((title) => ["commit-title", titleProblem(title)]),
    ["pr-opener", body === undefined ? undefined : openerProblem(body)],
  ];
  const problems = found.flatMap(([id, problem]) =>
    problem && isOn(id) ? [withSwitch(id, problem)] : [],
  );
  return [...new Set(problems)];
}

function report(problem) {
  console.log(
    process.env.GITHUB_ACTIONS
      ? `::error::${escapeForGitHub(problem)}`
      : problem,
  );
}

export function runRules() {
  const root = findRepo();
  if (!root) {
    console.error(
      "Nothing was checked because Git couldn't find a repo here. Install Git if you don't have it, then run this inside a repo.",
    );
    return 1;
  }
  const path = join(root, settingsFile);
  const source = existsSync(path) ? readFileSync(path, "utf8") : undefined;
  const { isOn, problem } = readSettings(source);
  if (problem) {
    report(problem);
    return 1;
  }

  const change = readChange();
  const problems = change ? findProblems(change, isOn) : [];
  for (const text of problems) report(text);
  if (!problems.length) {
    console.log(
      change
        ? "The Git rules are followed."
        : "There's no PR here, so the Git rules weren't checked.",
    );
  }
  const comments = isOn("comments") ? runComments() : 0;
  return problems.length || comments ? 1 : 0;
}
