import assert from "node:assert/strict";
import { test } from "node:test";
import { nextVersion } from "../scripts/version.js";

const cases = {
  "the first test release": [[], "major", true, "1.0.0-rc.1"],
  "another test release": [
    ["v1.0.0-rc.9", "v1.0.0-rc.10"],
    "major",
    true,
    "1.0.0-rc.11",
  ],
  "the release after its tests": [["v1.0.0-rc.2"], "major", false, "1.0.0"],
  "a patch to the newest version": [
    ["v1.9.0", "v1.10.0", "v1.10.1-rc.1"],
    "patch",
    false,
    "1.10.1",
  ],
  "a minor version": [["v1.2.3"], "minor", false, "1.3.0"],
  "a test of a new number": [
    ["v1.0.0", "v1.0.0-rc.3"],
    "minor",
    true,
    "1.1.0-rc.1",
  ],
  "tags that aren't releases": [["v1", "birds", ""], "major", false, "1.0.0"],
};

for (const [name, [tags, bump, isTest, expected]] of Object.entries(cases)) {
  test(`numbers ${name}`, () => {
    assert.equal(
      nextVersion({ tags, here: [], newer: [], bump, isTest }),
      expected,
    );
  });
}

test("turns a tested commit into a release", () => {
  const tags = ["v1.0.0-rc.1"];
  const request = { tags, here: tags, newer: [], bump: "major" };
  assert.equal(nextVersion({ ...request, isTest: false }), "1.0.0");
  assert.throws(() => nextVersion({ ...request, isTest: true }), /already/);
});

test("never releases a commit twice", () => {
  const tags = ["v1.0.0"];
  assert.throws(
    () =>
      nextVersion({
        tags,
        here: tags,
        newer: [],
        bump: "patch",
        isTest: false,
      }),
    /already released as v1\.0\.0/,
  );
});

test("never releases older code than the last release", () => {
  for (const tag of ["v1.0.1", "v1.1.0-rc.1"]) {
    const request = { tags: [tag], here: [], newer: [tag], bump: "patch" };
    for (const isTest of [true, false]) {
      assert.throws(() => nextVersion({ ...request, isTest }), /newer code/);
    }
  }
});
