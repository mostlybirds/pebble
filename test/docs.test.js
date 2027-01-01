import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readApp } from "../src/setup/files.js";
import { writeAll } from "../src/setup/write.js";
import { readDocs } from "../template/kit/.claude/skills/pebble/docs.mjs";
import { makeFolder } from "./helpers/repo.js";

const docs = fileURLToPath(new URL("../docs/", import.meta.url));
const sha = "a".repeat(40);
const pages = readdirSync(docs).filter((name) => name !== "README.md");
const read = (name) => readFileSync(join(docs, name), "utf8");
const questions = JSON.parse(
  readFileSync(new URL("questions.json", import.meta.url), "utf8"),
);

function makeApp(t) {
  const folder = makeFolder(t);
  writeAll(folder, readApp({ name: "nest", owner: "robin", pebble: sha }));
  return folder;
}

function failWith(status) {
  return () => {
    throw Object.assign(new Error("curl failed"), { status });
  };
}

test("reads every page for the version the repo uses", (t) => {
  const asked = [];
  const text = readDocs(makeApp(t), (address) => {
    asked.push(address);
    return read(address.split("/").at(-1));
  });
  const start = `https://raw.githubusercontent.com/mostlybirds/pebble/${sha}/docs/`;
  assert.ok(asked.every((address) => address.startsWith(start)));
  for (const page of pages) {
    assert.ok(text.includes(`/blob/${sha}/docs/${page}`), page);
    assert.ok(text.includes(read(page)), page);
  }
});

test("follows a version tag too", (t) => {
  const folder = makeApp(t);
  const workflow = join(folder, ".github/workflows/pebble.yml");
  const source = readFileSync(workflow, "utf8");
  writeFileSync(workflow, source.replace(sha, "v1.2.3"));
  const asked = [];
  readDocs(folder, (address) => {
    asked.push(address);
    return "";
  });
  assert.match(asked[0], /\/pebble\/v1\.2\.3\/docs\/README\.md$/);
});

test("says why it couldn't read the docs", (t) => {
  const app = makeApp(t);
  assert.match(readDocs(app, failWith(22)), /Update Pebble/);
  assert.match(readDocs(app, failWith(6)), /didn't answer/);
  assert.match(readDocs(makeFolder(t)), /doesn't say which version/);
});

test("finds the repo it's in when run as a command", (t) => {
  const folder = makeApp(t);
  const script = join(folder, ".claude/skills/pebble/docs.mjs");
  const { status, stdout } = spawnSync(process.execPath, [script], {
    encoding: "utf8",
    env: { ...process.env, PATH: "", Path: "" },
  });
  assert.equal(status, 0);
  assert.match(stdout, /didn't answer/);
});

test("has a test question for every page, and some it can't answer", () => {
  const asked = new Set(questions.map(({ page }) => page));
  assert.deepEqual([...asked].filter(Boolean).sort(), pages.sort());
  assert.ok(asked.has(undefined));
  for (const { page, answer } of questions) {
    if (page) assert.match(read(page), new RegExp(answer, "i"));
  }
});

test("only links to pages and headings that exist", () => {
  const toId = (heading) =>
    heading
      .toLowerCase()
      .replace(/[^\w\s-]/g, "")
      .replaceAll(" ", "-");
  for (const name of ["README.md", ...pages]) {
    for (const [, page, id] of read(name).matchAll(
      /\]\(([\w-]+\.md)(?:#([\w-]+))?\)/g,
    )) {
      assert.ok(pages.includes(page), `${name} links to ${page}`);
      const headings = read(page).match(/(?<=^#+ ).+$/gm);
      if (id) assert.ok(headings.map(toId).includes(id), `${name}: ${id}`);
    }
  }
});
