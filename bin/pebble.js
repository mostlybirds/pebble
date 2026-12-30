#!/usr/bin/env node
import { parseArgs } from "node:util";
import { runCheck } from "../src/check/command.js";
import { runComments } from "../src/comments/command.js";
import { runRules } from "../src/rules/command.js";

const help = `Pebble gets a repo ready to ship.

It can't set up a repo yet. Follow along at https://github.com/mostlybirds/pebble

What works today:
  pebble check      List what this repo is missing, without changing anything
                    Add --except <rule> to skip a rule
  pebble comments   Check that the comments in this repo are short
  pebble rules      Check the comments, branch name and commit titles
`;

function readRequest() {
  const options = {
    help: { type: "boolean" },
    except: { type: "string", multiple: true },
  };
  try {
    const request = parseArgs({ options, allowPositionals: true });
    return { ...request.values, command: request.positionals.join(" ") };
  } catch {
    return {};
  }
}

const { command, except, help: wantsHelp } = readRequest();

if (wantsHelp || (command === "" && !except)) {
  process.stdout.write(help);
} else if (command === "check") {
  process.exitCode = await runCheck(except ?? []);
} else if (command === "comments" && !except) {
  process.exitCode = runComments();
} else if (command === "rules" && !except) {
  process.exitCode = runRules();
} else {
  const request = process.argv.slice(2).join(" ");
  process.stderr.write(`Pebble doesn't know "${request}".\n\n${help}`);
  process.exitCode = 1;
}
