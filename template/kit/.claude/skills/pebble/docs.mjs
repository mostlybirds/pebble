import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

const workflow = ".github/workflows/pebble.yml";
const pin = /mostlybirds\/pebble\/\.github\/workflows\/check\.yml@([\w.-]+)/;
const notFound = 22;

// curl follows the cloud proxy
function download(address) {
  return execFileSync("curl", ["-fsSL", "--max-time", "20", address], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function readPin(root) {
  try {
    return pin.exec(readFileSync(join(root, workflow), "utf8"))?.[1];
  } catch {
    return undefined;
  }
}

export function readDocs(root, get = download) {
  const version = readPin(root);
  if (!version) {
    return `The docs couldn't be read, because ${workflow} doesn't say which version of Pebble this repo uses. Run Pebble again to put it back.`;
  }
  const raw = `https://raw.githubusercontent.com/mostlybirds/pebble/${version}/docs`;
  const page = `https://github.com/mostlybirds/pebble/blob/${version}/docs`;
  try {
    const index = get(`${raw}/README.md`);
    const links = index.matchAll(/\]\(([\w-]+\.md)\)/g);
    const names = new Set(Array.from(links, ([, name]) => name));
    return [...names]
      .map((name) => `Page: ${page}/${name}\n\n${get(`${raw}/${name}`)}`)
      .join("\n---\n\n");
  } catch ({ status }) {
    return status === notFound
      ? "The docs couldn't be read, because this repo's version of Pebble doesn't have them. Update Pebble, then ask again."
      : "The docs couldn't be read, because raw.githubusercontent.com didn't answer. Check the connection, or the network access of this cloud session, then ask again.";
  }
}

if (realpathSync(process.argv[1]) === realpathSync(import.meta.filename)) {
  console.log(readDocs(join(import.meta.dirname, "../../..")));
}
