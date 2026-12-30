import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const template = fileURLToPath(new URL("../../template/", import.meta.url));

// npm leaves these out
const realNames = { _gitignore: ".gitignore", "_biome.json": "biome.json" };

function readFolder(folder, values) {
  const root = join(template, folder);
  const entries = readdirSync(root, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const source = readFileSync(join(entry.parentPath, entry.name), "utf8");
      const name = realNames[entry.name] ?? entry.name;
      const path = join(relative(root, entry.parentPath), name);
      const text = source
        .replaceAll("\r\n", "\n")
        .replace(/__(name|owner|pebble)__/g, (_, key) => values[key]);
      return [path.replaceAll("\\", "/"), text];
    });
  return Object.fromEntries(files.sort(([a], [b]) => (a < b ? -1 : 1)));
}

// Rerunning only updates these
export const readKit = (values) => readFolder("kit", values);

export const readExtra = (name) => readFolder(`extras/${name}`, {});

export const readApp = (values) => ({
  ...readFolder("app", values),
  ...readKit(values),
});
