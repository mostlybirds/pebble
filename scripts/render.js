import { execFileSync } from "node:child_process";
import { readApp, readExtra } from "../src/setup/files.js";
import { writeAll } from "../src/setup/write.js";

const [folder = "new-app"] = process.argv.slice(2);
const git = (...options) =>
  execFileSync("git", options, { encoding: "utf8" });

const pebble = process.env.PEBBLE_COMMIT || git("rev-parse", "HEAD").trim();
writeAll(folder, readApp({ name: "new-app", owner: "octocat", pebble }));
// The metrics page replaces app.yml
const [metrics] = Object.values(readExtra("metrics"));
writeAll(folder, {
  ".github/workflows/app-metrics.yml": metrics,
  ...readExtra("review"),
});
git("-C", folder, "init", "--quiet", "--initial-branch=main");
