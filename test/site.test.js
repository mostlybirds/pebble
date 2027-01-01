import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const site = new URL("site/", root);
const addresses = [site, new URL("phone/", site)];
const read = (address) => readFileSync(new URL("index.html", address), "utf8");
const page = read(site);
const readme = readFileSync(new URL("README.md", root), "utf8");

test("the page and the README give the same commands", () => {
  const commands = [...page.matchAll(/<code[^>]*>(npx [^<]+)<\/code>/g)];
  assert.equal(commands.length, 2);
  for (const [, command] of commands) assert.ok(readme.includes(command));
});

test("every file the pages use exists", () => {
  for (const address of addresses) {
    const source = read(address);
    const files = [...source.matchAll(/(?:href|src)="([^"#:]+)"/g)];
    for (const [, file] of files) {
      assert.ok(existsSync(new URL(file, address)), file);
    }
    const shared = source.match(/og:image" content="[^"]+\/pebble\/([^"]+)"/);
    assert.ok(existsSync(new URL(shared[1], site)), shared[1]);
  }
});

test("every link to Pebble's docs points to a real file", () => {
  for (const address of addresses) {
    const links = [
      ...read(address).matchAll(/\/pebble\/blob\/main\/([^"#]+)/g),
    ];
    assert.ok(links.length > 0);
    for (const [, file] of links) {
      assert.ok(existsSync(new URL(file, root)), file);
    }
  }
});
