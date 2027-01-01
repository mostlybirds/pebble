import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";

const released = /^v(\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?$/;

export function nextVersion({ tags, here, newer, bump, isTest }) {
  const later = newer.find((tag) => released.test(tag));
  if (later) {
    throw new Error(
      `${later} has newer code than this. Start a new run instead of re-running this one.`,
    );
  }
  const done = here.find(
    (tag) => released.test(tag) && (isTest || !tag.includes("-")),
  );
  if (done) throw new Error(`This commit is already released as ${done}.`);

  const versions = tags
    .map((tag) => released.exec(tag)?.slice(1).map((part) => Number(part ?? NaN)))
    .filter(Boolean);
  const [major, minor, patch] = versions
    .filter(([, , , test]) => Number.isNaN(test))
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0] ?? [0, 0, 0];
  const next = {
    major: [major + 1, 0, 0],
    minor: [major, minor + 1, 0],
    patch: [major, minor, patch + 1],
  }[bump];
  if (!next) throw new Error("Pick patch, minor or major.");
  if (!isTest) return next.join(".");

  const tests = versions
    .filter((version) => next.every((part, index) => part === version[index]))
    .map(([, , , test]) => test);
  return `${next.join(".")}-rc.${Math.max(0, ...tests) + 1}`;
}

if (realpathSync(process.argv[1]) === realpathSync(import.meta.filename)) {
  const readTags = (...options) =>
    execFileSync("git", ["tag", ...options], { encoding: "utf8" }).split("\n");
  const [bump, test] = process.argv.slice(2);
  try {
    const tags = readTags();
    const here = readTags("--points-at", "HEAD");
    const newer = readTags("--contains", "HEAD").filter(
      (tag) => !here.includes(tag),
    );
    const isTest = test === "true";
    console.log(nextVersion({ tags, here, newer, bump, isTest }));
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
