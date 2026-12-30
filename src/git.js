import { execFileSync } from "node:child_process";

export function git(...options) {
  return execFileSync("git", options, {
    encoding: "utf8",
    maxBuffer: 2 ** 28,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

export function findRepo() {
  try {
    return git("rev-parse", "--show-toplevel").trim();
  } catch {
    return undefined;
  }
}
