import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export function makeFolder(t) {
  const folder = mkdtempSync(join(tmpdir(), "pebble-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

export function makeRepo(t, files) {
  const folder = makeFolder(t);
  execFileSync("git", ["init", "--quiet", "--template=", folder]);
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), source);
  }
  return folder;
}
