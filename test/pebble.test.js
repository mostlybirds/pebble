import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const command = fileURLToPath(new URL("../bin/pebble.js", import.meta.url));
const run = (...options) =>
  spawnSync(process.execPath, [command, ...options], { encoding: "utf8" });

test("explains what it does", () => {
  const { status, stdout } = run("--help");
  assert.equal(status, 0);
  assert.match(stdout, /gets a repo ready to ship/);
});

test("rejects a request it doesn't know", () => {
  for (const request of [
    ["--birds"],
    ["check", "birds"],
    ["rules", "--except", "comments"],
    ["../birds"],
  ]) {
    const { status, stderr } = run(...request);
    assert.equal(status, 1);
    assert.match(stderr, /doesn't know/);
  }
});
