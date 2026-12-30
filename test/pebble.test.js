import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const command = fileURLToPath(new URL("../bin/pebble.js", import.meta.url));

test("says that it isn't ready", () => {
  const output = execFileSync(process.execPath, [command], {
    encoding: "utf8",
  });
  assert.match(output, /can't set up a repo yet/);
});
