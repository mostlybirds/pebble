#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { runCheck } from "../src/check/command.js";
import { runComments } from "../src/comments/command.js";
import { runRules } from "../src/rules/command.js";
import { runSetup } from "../src/setup/command.js";

const help = `Pebble gets a repo ready to ship.

  pebble            Make a new app, or update the files Pebble put in this repo
                    Add a name to skip the first question: pebble my-app
  pebble check      List what this repo is missing, without changing anything
                    Add --except <rule> to skip a rule
  pebble comments   Check that the comments in this repo are short
  pebble rules      Check the comments, branch name and commit titles

It asks before every change. Read more at https://github.com/mostlybirds/pebble
`;

function readRequest() {
  const options = {
    help: { type: "boolean" },
    except: { type: "string", multiple: true },
  };
  try {
    const request = parseArgs({ options, allowPositionals: true });
    const [command, ...rest] = request.positionals;
    return { ...request.values, command, isTooLong: rest.length > 0 };
  } catch {
    return { isTooLong: true };
  }
}

const { command, except, isTooLong, help: wantsHelp } = readRequest();
const isOnlyCheck = except && command !== "check";

if (wantsHelp) {
  process.stdout.write(help);
} else if (isTooLong || isOnlyCheck || /[^a-z0-9-]/.test(command ?? "")) {
  const request = process.argv.slice(2).join(" ");
  process.stderr.write(`Pebble doesn't know "${request}".\n\n${help}`);
  process.exitCode = 1;
} else if (command === "check") {
  process.exitCode = await runCheck(except ?? []);
} else if (command === "comments") {
  process.exitCode = runComments();
} else if (command === "rules") {
  process.exitCode = runRules();
} else {
  const manifest = new URL("../package.json", import.meta.url);
  const { version } = JSON.parse(readFileSync(manifest, "utf8"));
  process.exitCode = await runSetup(command, version);
}
