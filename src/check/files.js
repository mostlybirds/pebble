import { existsSync } from "node:fs";
import { posix } from "node:path";
import { git } from "../git.js";

function tryGit(...options) {
  try {
    return git(...options);
  } catch {
    return "";
  }
}

// A cloud session's view
export function readFiles(root) {
  const modes = new Map();
  const tree = tryGit("-C", root, "ls-tree", "-r", "-z", "HEAD");
  for (const entry of tree.split("\0")) {
    const [details, path] = entry.split("\t");
    if (path) modes.set(path, details.split(" ")[0]);
  }

  function read(path) {
    if (!modes.has(path)) return undefined;
    const text = git("-C", root, "cat-file", "blob", `HEAD:${path}`);
    const isLink = modes.get(path) === "120000";
    if (isLink) return read(posix.join(posix.dirname(path), text));
    return text.replace(/^\uFEFF/, "");
  }

  return {
    branch: tryGit("-C", root, "branch", "--show-current").trim(),
    isCommitted: (path) => modes.has(path),
    isRunnable: (path) => modes.get(path) === "100755",
    isOnlyHere: (path) =>
      !modes.has(path) && existsSync(posix.join(root, path)),
    read,
  };
}
