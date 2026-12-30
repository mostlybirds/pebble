const personalPath =
  /(?<![\w.])\/(?:(?:mnt\/)?[a-z]\/)?(?:Users|home)\/\w|[A-Za-z]:\\+Users\\/;
const personalStart = /^(?:~|\$HOME|\$\{HOME\}|[A-Z]:)(?:[\\/]|$)/;
const windowsOnly =
  /^(?:powershell|pwsh|cmd)$|\.(?:exe|bat|cmd|ps1)$|%[A-Z_]{4,}%|\$env:/i;
const projectFolder =
  /^(?:\$(?:\{CLAUDE_PROJECT_DIR\}|CLAUDE_PROJECT_DIR)[\\/]|(?:\.\/)?(?=\.claude\/))/;
const scriptFile = /\.(?:[cm]?[jt]s|sh|py|rb)$/;
const mergeCommands = ["", "gh", "gh pr", "gh pr merge"];

export function listHooks(settings) {
  return Object.entries(settings.hooks ?? {}).flatMap(([event, groups]) =>
    [groups].flat().flatMap((group) =>
      [group?.hooks ?? []].flat().map((hook) => ({
        type: "command",
        ...hook,
        event,
        matcher: group.matcher,
      })),
    ),
  );
}

function wordsOf({ command = "", args }) {
  if (Array.isArray(args)) return [command, ...args].map(String);
  const words = String(command).match(/(?:"[^"]*"|'[^']*'|[^\s"';&|])+/g) ?? [];
  return words.map((word) => word.replace(/["']/g, ""));
}

function scriptsOf(hook) {
  return wordsOf(hook)
    .filter((word) => projectFolder.test(word) && scriptFile.test(word))
    .map((word) => word.replace(projectFolder, ""));
}

export function coversMerges(rule) {
  const start = /^Bash\((.*?)[: ]?\*\)$/.exec(rule)?.[1];
  return rule === "Bash" || mergeCommands.includes(start);
}

export function guardsMerges(hook, files) {
  const isOnBash = /^\*?$|\bBash\b/.test(hook.matcher ?? "");
  if (hook.event !== "PreToolUse" || !isOnBash || hook.async) return false;
  if (hook.if && !coversMerges(hook.if)) return false;
  if (cloudProblem(hook, files)) return false;
  const scripts = scriptsOf(hook).map((path) => files.read(path));
  const text = [...wordsOf(hook), hook.prompt, ...scripts].join("\n");
  return /merge(?!-)/i.test(text);
}

function scriptProblem(path, files) {
  if (path.includes("\\")) return `uses ${path}, but Linux needs / in paths`;
  if (!files.isCommitted(path)) return `runs ${path}, which isn't committed`;
  if (personalPath.test(files.read(path))) {
    return `runs ${path}, which uses a path on somebody's own computer`;
  }
  return undefined;
}

// What stops a cloud hook
export function cloudProblem(hook, files) {
  if (hook.type !== "command") return undefined;
  const words = wordsOf(hook);
  const personal = words.find(
    (word) => personalPath.test(word) || personalStart.test(word),
  );
  if (personal) return `uses ${personal}, a path on somebody's own computer`;
  if (hook.shell === "powershell") return "needs PowerShell";
  const windows = words.find((word) => windowsOnly.test(word));
  if (windows) return `uses ${windows}, which only works on Windows`;

  const scripts = scriptsOf(hook);
  const isProgram = projectFolder.test(words[0]) && scriptFile.test(words[0]);
  if (isProgram && files.isCommitted(scripts[0])) {
    if (!files.isRunnable(scripts[0])) {
      return `runs ${scripts[0]} directly, but Git doesn't mark it as a program`;
    }
  }
  return scripts.map((path) => scriptProblem(path, files)).find(Boolean);
}
