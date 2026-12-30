import {
  branchProblem,
  openerProblem,
  settingsFile,
  titleProblem,
  withSwitch,
} from "./rules.mjs";
import { parse, readFlags } from "./shell.mjs";

const merges = "This merges a PR, or sets one to merge by itself.";
const mergeTools = /^mcp__.*(?:merge_pull_request|auto_?merge|merge_queue)/i;
const fileTools = /^mcp__.*(?:push_files|create_or_update_file|delete_file)$/i;
const prTools = /^mcp__.*(?:create|update)_pull_request$/i;
const mergeQueries =
  /mergePullRequest|enablePullRequestAutoMerge|enqueuePullRequest|mergeBranch|updateRefs?\b|createCommitOnBranch/;
const ownFiles =
  /(?:^|[\\/])(?:pebble\.json|\.claude[\\/](?:settings|hooks).*)$/;

const shells = /^(?:bash|sh|zsh|pwsh|powershell|eval|cmd)$/;
const readers = /^(?:echo|printf|cat|grep|rg|sed|head|tail|write-output)$/;
const wrappers =
  /^(?:sudo|env|command|exec|time|timeout|nohup|xargs|if|then|else|elif|do|while|until|!|\{|\}|-.*|\d+\w?|\w+=.*)$/s;
const gitValues = ["C", "c", "git-dir", "work-tree", "namespace"];
const prValues = [
  ..."tbFBHalmprTR",
  ..."title body body-file base head assignee label milestone project reviewer template repo".split(
    " ",
  ),
];
const apiValues = [
  ..."XfFHqtp",
  ..."method raw-field field header jq template preview input cache hostname".split(
    " ",
  ),
];

const nameOf = ({ text }) =>
  text
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.exe$/i, "");
const firstLine = (text) => text.trim().split(/\r?\n/)[0];
const known = (word) => (word && !word.isUnknown ? word.text : undefined);

function inspect(command, isPowerShell, startRepo) {
  const problems = [];
  const reasons = [];
  let repo = startRepo;
  let current = startRepo.branch();
  let skipTitles = 0;
  const newTags = [];

  const checkBranch = (name) =>
    name && problems.push(["branch-name", branchProblem(name)]);
  const checkTitle = (text) =>
    text && problems.push(["commit-title", titleProblem(firstLine(text))]);
  const checkBody = (text) =>
    text !== undefined && problems.push(["pr-opener", openerProblem(text)]);
  const changesMain = () =>
    reasons.push(`This changes ${repo.mainBranch()} directly, without a PR.`);
  const cantTell = () =>
    reasons.push(`This push might change ${repo.mainBranch()} without a PR.`);

  function enter(folder) {
    repo = folder === undefined ? undefined : repo?.at(folder);
    current = repo?.branch();
    repo ??= { ...startRepo, unpushedTitles: () => [] };
  }

  function start(name) {
    checkBranch(name);
    current = name;
  }

  function push(words) {
    const values = ["o", "push-option", "repo", "receive-pack", "exec"];
    const { get, rest } = readFlags(words, values);
    if (get("dry-run", "n")) return;
    if (get("all", "mirror", "branches")) return cantTell();
    for (const title of repo.unpushedTitles().slice(skipTitles)) {
      checkTitle(title);
    }
    const [, ...targets] = rest;
    if (!targets.length) {
      if (get("tags")) return;
      targets.push({ text: "HEAD" });
    }
    for (const [index, { text, isUnknown }] of targets.entries()) {
      if (text === "tag" || targets[index - 1]?.text === "tag") continue;
      const [from, to = from] = text.replace(/^\+/, "").split(":");
      const name =
        to === "HEAD" || to === "@"
          ? current
          : to.replace(/^(?:refs\/)?heads\//, "");
      if (isUnknown || !name) cantTell();
      else if (name === repo.mainBranch()) changesMain();
      else if (get("delete", "d") || !from || /^refs\/tags\//.test(to))
        continue;
      else if (!newTags.includes(name) && !repo.hasTag(name)) checkBranch(name);
    }
  }

  function commit(words) {
    const values = [..."mFCct", "message", "file", "author", "date"];
    const { get } = readFlags(words, values);
    if (get("amend")) skipTitles = Math.max(skipTitles, 1);
    if (get("fixup", "squash")) return;
    const file = known(get("F", "file"));
    checkTitle(known(get("m", "message")) ?? (file && repo.read(file)));
  }

  const gitCommands = {
    push,
    commit,
    checkout(words) {
      const { get, rest } = readFlags(words, ["b", "B", "orphan"]);
      const made = get("b", "B", "orphan");
      if (made) start(known(made));
      else if (rest.length === 1 && repo.hasBranch(rest[0].text)) {
        current = known(rest[0]);
      }
    },
    switch(words) {
      const values = ["c", "C", "create", "force-create", "orphan"];
      const { get, rest } = readFlags(words, values);
      const made = get(...values);
      if (made) start(known(made));
      else current = known(rest[0] ?? {});
    },
    worktree(words) {
      checkBranch(known(readFlags(words, ["b", "B"]).get("b", "B")));
    },
    branch(words) {
      const { get, rest } = readFlags(words, []);
      if (!get("m", "M", "move")) return;
      const name = known(rest.at(-1));
      checkBranch(name);
      if (rest.length === 1 || rest[0]?.text === current) current = name;
    },
    tag: (words) => newTags.push(...words.map(({ text }) => text)),
    reset: () => {
      skipTitles = Number.POSITIVE_INFINITY;
    },
    rebase: () => {
      skipTitles = Number.POSITIVE_INFINITY;
    },
  };

  function git(words) {
    const at = words.findIndex(
      ({ text }, index) =>
        !text.startsWith("-") &&
        !/^(?:-[Cc]|--(?:git-dir|work-tree|namespace))$/.test(
          words[index - 1]?.text,
        ),
    );
    if (at < 0) return;
    const folder = readFlags(words.slice(0, at), gitValues).get("C");
    const before = [repo, current];
    if (folder) enter(known(folder));
    const name = words[at].text;
    if (Object.hasOwn(gitCommands, name))
      gitCommands[name](words.slice(at + 1));
    if (folder) [repo, current] = before;
  }

  function checkRequest(path, method, fields) {
    const main = repo.mainBranch();
    const branch = fields.branch ?? main;
    if (/\/pulls?\/[^/]+\/(?:merge|auto-merge)\b/.test(path)) {
      reasons.push(merges);
    } else if (
      /\/merges\b/.test(path) ||
      path.replace(/["'].*$/, "").endsWith(`git/refs/heads/${main}`) ||
      (/\/contents\//.test(path) && branch.replace(/^.*heads\//, "") === main)
    ) {
      changesMain();
    } else if (/\/pulls(?:\/\d+)?\/?$/.test(path)) {
      checkTitle(fields.title);
      checkBody(fields.body);
      if (method === "POST" && fields.head) {
        checkBranch(fields.head.split(":").at(-1));
      }
    }
  }

  function api(words) {
    const { get, rest } = readFlags(words, apiValues);
    const [{ text: path } = { text: "" }] = rest;
    const pairs = words.flatMap((word) => {
      const [, name, value] =
        /^(?:-[fF]|--(?:raw-)?field=)?([\w[\]]+)=([\s\S]*)$/.exec(word.text) ??
        [];
      if (!name || (word.isUnknown && name !== "query")) return [];
      const file = value.startsWith("@") && repo.read(value.slice(1));
      return [[name, file || value]];
    });
    const fields = Object.fromEntries(pairs);
    if (/^\/?graphql$/.test(path)) {
      const input = known(get("input"));
      const query = `${fields.query} ${input && repo.read(input)}`;
      if (mergeQueries.test(query)) reasons.push(merges);
      return;
    }
    const isWrite = pairs.length || get("input");
    const method = known(get("X", "method")) ?? (isWrite ? "POST" : "GET");
    if (method.toUpperCase() !== "GET") {
      checkRequest(path, method.toUpperCase(), fields);
    }
  }

  function gh(words, input) {
    const { get, rest } = readFlags(words, prValues);
    const [group, action] = rest.map(({ text }) => text);
    if (group === "api")
      return api(
        words.slice(words.findIndex(({ text }) => text === "api") + 1),
      );
    if (group !== "pr") return;
    if (action === "merge") reasons.push(merges);
    if (!/^(?:create|new|edit)$/.test(action)) return;
    checkTitle(known(get("t", "title")));
    const file = known(get("F", "body-file"));
    const body = file === "-" ? input : file && repo.read(file);
    checkBody(known(get("b", "body")) ?? body);
  }

  function run(command, isPowerShell) {
    for (const { words, input } of parse(command, isPowerShell)) {
      const at = words.findIndex(({ text }) => !wrappers.test(text));
      if (at < 0) continue;
      const name = nameOf(words[at]).toLowerCase();
      const others = words.slice(at + 1);
      if (name === "git") git(others);
      else if (name === "gh") gh(others, input);
      else if (/^(?:cd|pushd|set-location)$/.test(name)) {
        enter(known(others.find(({ text }) => !text.startsWith("-"))));
      } else if (shells.test(name)) {
        const isOther = /^(?:pwsh|powershell)$/.test(name);
        const text = others.map(({ text }) => text);
        const scripts = name === "eval" ? [text.join(" ")] : text;
        for (const script of [...scripts, input ?? ""]) {
          if (/\s/.test(script)) run(script, isOther);
        }
      } else if (!readers.test(name)) {
        const text = [...words.map(({ text }) => text), input].join(" ");
        const url = /api\.github\.com(\/[^\s"']+)/.exec(text)?.[1];
        const isWrite = /\b(?:PUT|POST|PATCH|DELETE)\b/i.test(text);
        if (/graphql/.test(url) && mergeQueries.test(text)) {
          reasons.push(merges);
        } else if (url && isWrite) checkRequest(url, "", {});
      }
    }
  }

  run(command, isPowerShell);
  return { problems, reasons };
}

function inspectTool(tool, input, repo) {
  const problems = [];
  const reasons = mergeTools.test(tool) ? [merges] : [];
  if (prTools.test(tool)) {
    if (input.head) {
      problems.push([
        "branch-name",
        branchProblem(input.head.split(":").at(-1)),
      ]);
    }
    if (input.title) problems.push(["commit-title", titleProblem(input.title)]);
    if (input.body) problems.push(["pr-opener", openerProblem(input.body)]);
  }
  const main = repo.mainBranch();
  if (fileTools.test(tool) && (input.branch ?? main) === main) {
    reasons.push(`This changes ${main} directly, without a PR.`);
  }
  return { problems, reasons };
}

export function decide({ tool_name: tool, tool_input: input = {} }, repo) {
  const { isOn, problem: broken } = repo.settings;
  const note = broken ? `\n${broken} Until it's fixed, every rule is on.` : "";
  const answer = (permissionDecision, reason) => ({
    permissionDecision,
    reason: `${reason}${note}`,
  });
  const file = input.file_path ?? input.notebook_path;
  if (file) {
    return ownFiles.test(file)
      ? answer("ask", `This changes ${settingsFile} or Claude's own rules.`)
      : undefined;
  }

  const { problems, reasons } = tool.startsWith("mcp__")
    ? inspectTool(tool, input, repo)
    : inspect(String(input.command ?? ""), tool === "PowerShell", repo);
  const found = problems.flatMap(([id, problem]) =>
    problem && isOn(id) ? [withSwitch(id, problem)] : [],
  );
  if (found.length) return answer("deny", [...new Set(found)].join("\n"));
  return reasons.length && isOn("ask-before-merge")
    ? answer("ask", `${reasons[0]} A person has to say yes.`)
    : undefined;
}
