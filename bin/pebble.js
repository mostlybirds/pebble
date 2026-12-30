#!/usr/bin/env node
import { runComments } from "../src/comments/command.js";

const help = `Pebble gets a repo ready to ship.

It can't set up a repo yet. Follow along at https://github.com/mostlybirds/pebble

What works today:
  pebble comments   Check that the comments in this repo are short
`;

const request = process.argv.slice(2).join(" ");

if (request === "" || request === "--help") {
  process.stdout.write(help);
} else if (request === "comments") {
  process.exitCode = runComments();
} else {
  process.stderr.write(`Pebble doesn't know "${request}".\n\n${help}`);
  process.exitCode = 1;
}
