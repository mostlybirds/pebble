import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkComments, isCheckedFile } from "./rule.js";

function git(...options) {
  return execFileSync("git", options, {
    encoding: "utf8",
    maxBuffer: 2 ** 28,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function isFile(root, file) {
  return lstatSync(join(root, file)).isFile();
}

// Tracked and new files
function listFiles(root) {
  const options = ["-z", "--cached", "--others", "--exclude-standard"];
  const files = git("-C", root, "ls-files", ...options).split("\0");
  return [...new Set(files)].filter(
    (file) => file && lstatSync(join(root, file), { throwIfNoEntry: false }),
  );
}

function withFolders(files) {
  const paths = new Set(files);
  for (const file of files) {
    for (const { index } of file.matchAll(/\//g)) {
      paths.add(file.slice(0, index));
      paths.add(file.slice(0, index + 1));
    }
  }
  return paths;
}

function escapeForGitHub(text) {
  return text
    .replaceAll("%", "%25")
    .replaceAll("\r", "%0D")
    .replaceAll("\n", "%0A");
}

function format({ file, line, message }) {
  const text = `${file}:${line}: ${message}`;
  if (!process.env.GITHUB_ACTIONS) return text;
  const path = escapeForGitHub(file)
    .replaceAll(":", "%3A")
    .replaceAll(",", "%2C");
  return `::error file=${path},line=${line}::${escapeForGitHub(text)}`;
}

export function runComments() {
  let root;
  try {
    root = git("rev-parse", "--show-toplevel").trim();
  } catch {
    console.error(
      "The comments weren't checked because Git couldn't find a repo here. Install Git if you don't have it, then run this inside a repo.",
    );
    return 1;
  }

  const files = listFiles(root);
  const paths = withFolders(files);
  const checked = files.filter(
    (file) => isCheckedFile(file) && isFile(root, file),
  );
  const problems = checked.flatMap((file) => {
    const source = readFileSync(join(root, file), "utf8");
    const found = checkComments(file, source, (path) => paths.has(path));
    return found.map((problem) => ({ file, ...problem }));
  });

  if (problems.length) {
    console.log(problems.map(format).join("\n"));
    console.log(`\nComments to fix: ${problems.length}`);
    return 1;
  }
  console.log(
    `Every comment follows the rule. Terraform, Python and YAML files checked: ${checked.length}`,
  );
  return 0;
}
