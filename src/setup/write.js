import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { settingsFile } from "../../template/kit/.claude/hooks/pebble/rules.mjs";

// Never replaced
const yours = [settingsFile, ".github/CODEOWNERS"];

function write(root, path, text) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

export function writeAll(root, files) {
  for (const [path, text] of Object.entries(files)) write(root, path, text);
}

function showDiff(path, before, after) {
  const folder = mkdtempSync(join(tmpdir(), "pebble-"));
  try {
    writeAll(folder, { [`yours/${path}`]: before, [`pebble/${path}`]: after });
    const files = [`yours/${path}`, `pebble/${path}`];
    const options = ["diff", "--no-index", "--no-ext-diff", "--no-prefix"];
    const { stdout } = spawnSync("git", [...options, "--", ...files], {
      cwd: folder,
      encoding: "utf8",
    });
    return stdout.slice(stdout.indexOf("---"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

export async function updateKit(root, files, { say, confirm }) {
  let changes = 0;
  for (const [path, text] of Object.entries(files)) {
    const file = join(root, path);
    if (!existsSync(file)) {
      if (!(await confirm(`${path} is missing. Add it?`))) continue;
    } else {
      const current = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
      if (yours.includes(path) || current === text) continue;
      say(`\n${showDiff(path, current, text)}`);
      const question = `Replace your ${path} with Pebble's? You'd lose the lines marked with a minus.`;
      if (!(await confirm(question))) continue;
    }
    write(root, path, text);
    changes += 1;
  }
  return changes;
}
