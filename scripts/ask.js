import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const form = "https://github.com/mostlybirds/pebble/issues/new/choose";
const list = new URL("../test/questions.json", import.meta.url);
const questions = JSON.parse(readFileSync(list, "utf8"));
const render = fileURLToPath(new URL("render.js", import.meta.url));
const atOnce = 4;

const isRight = ({ page, answer }, said) =>
  page
    ? said.includes(page) && new RegExp(answer, "i").test(said)
    : said.includes(form);

async function ask(question, cwd) {
  const options = ["--print", "--setting-sources", "project"];
  const asking = promisify(execFile)(
    "claude",
    [...options, `/pebble ${question}`],
    { cwd },
  );
  asking.child.stdin.end();
  return (await asking).stdout.trim();
}

const folder = mkdtempSync(join(tmpdir(), "pebble-"));
let wrong = 0;
try {
  execFileSync(process.execPath, [render, folder], { stdio: "inherit" });
  const waiting = [...questions];
  const work = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const said = await ask(next.question, folder);
      const passed = isRight(next, said);
      if (!passed) wrong += 1;
      console.log(`\n${passed ? "Right" : "WRONG"}: ${next.question}\n${said}`);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, work));
} finally {
  rmSync(folder, { recursive: true, force: true });
}
console.log(`\nAsked: ${questions.length}. Wrong: ${wrong}.`);
process.exitCode = wrong ? 1 : 0;
