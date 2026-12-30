export const settingsFile = "pebble.json";
export const ruleIds = [
  "comments",
  "branch-name",
  "commit-title",
  "pr-opener",
  "ask-before-merge",
];
export const opener = "In this PR I:";

export function readSettings(source) {
  const everyRule = { isOn: () => true };
  if (source === undefined) return everyRule;
  let rules;
  try {
    rules = JSON.parse(source.replace(/^\uFEFF/, "")).rules ?? {};
  } catch {
    return { ...everyRule, problem: `${settingsFile} isn't valid JSON.` };
  }
  const stranger = Object.keys(rules).find((id) => !ruleIds.includes(id));
  if (stranger !== undefined) {
    const problem = `${settingsFile} has a rule called "${stranger}", which Pebble doesn't know. Use one of these: ${ruleIds.join(", ")}.`;
    return { ...everyRule, problem };
  }
  return { isOn: (id) => rules[id] !== false };
}

export function withSwitch(id, problem) {
  return `${problem} To turn this rule off, set "${id}" to false under "rules" in ${settingsFile}.`;
}

// The last two are GitHub's
const goodBranches = [
  /^(?:main|master)$/,
  /^[A-Z][A-Z0-9]*-\d+$/,
  /^[a-z]+\/[A-Za-z0-9][\w./-]*$/,
  /^revert-\d+-/,
  /(?:^|-)patch-\d+$/,
];

export function branchProblem(name) {
  if (goodBranches.some((pattern) => pattern.test(name))) return undefined;
  return `The branch "${name}" needs a clearer name. Use a kind of change and a few words, like fix/login-button, or a ticket key on its own, like ABC-123. Rename it with git branch -m <new name>.`;
}

export function titleProblem(title) {
  if (title.startsWith('Revert "')) return undefined;
  const reason = [
    [/^(?:fixup|squash|amend)! /, "is a follow-up. Fold it into its commit"],
    [/^\p{Ll}/u, "should start with a capital letter"],
    [/\.$/, "shouldn't end with a period"],
    [/^.{73,}$/u, "is too long. Use 72 characters or fewer"],
  ].find(([pattern]) => pattern.test(title))?.[1];
  return reason && `The title "${title}" ${reason}.`;
}

export function openerProblem(body) {
  const lines = (body ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  if (/^Reverts \S+$/.test(lines[0])) return undefined;
  if (lines[0] === opener && /^[-*] \S/.test(lines[1])) return undefined;
  return `The PR description should start with "${opener}", then a short list of what changed.`;
}
