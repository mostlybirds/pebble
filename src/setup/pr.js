import { git } from "../git.js";

function pickBranch(root) {
  const taken = git("-C", root, "branch", "--all", "--format=%(refname)");
  const isTaken = (name) =>
    taken.split("\n").some((ref) => ref.trim().endsWith(`/${name}`));
  let name = "update/pebble";
  for (let next = 2; isTaken(name); next += 1) name = `update/pebble-${next}`;
  return name;
}

// True when a PR is needed
export function explainPr(root, files, prompt) {
  if (!files.length) return false;
  const options = ["--modified", "--others", "--exclude-standard", "--"];
  const found = git("-C", root, "ls-files", ...options, ...files).split("\n");
  const unsaved = files.filter((path) => found.includes(path));
  if (!unsaved.length) return false;
  const isOnMain =
    git("-C", root, "branch", "--show-current").trim() === "main";
  const commands = [
    `cd "${root}"`,
    isOnMain && `git switch -c ${pickBranch(root)}`,
    `git add ${unsaved.join(" ")}`,
    'git commit -m "Update files from Pebble"',
    "git push -u origin HEAD",
    "gh pr create --web",
  ].filter(Boolean);
  prompt.say(
    `\nThese changes are only on your computer. To add them to your app, look them over, run these, then merge the PR:\n\n  ${commands.join("\n  ")}`,
  );
  return true;
}
