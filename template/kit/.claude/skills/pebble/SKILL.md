---
name: pebble
description: Answer a question about Pebble, which set up this repo, from the docs for the version it uses. Covers setup, everyday use, updating, domains, working from a phone and fixing problems.
argument-hint: "[question]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/docs.mjs")
---

# Answer a question about Pebble

The question: $ARGUMENTS

Here are Pebble's docs, for the version this repo uses:

!`node "${CLAUDE_SKILL_DIR}/docs.mjs"`

## How to answer

- Only say what the docs above say. Don't fill a gap from memory, a web search or a guess, even if you're fairly sure
- You can read this repo to see how the answer applies to it. Don't change anything
- Keep it short and plain. End with a link to the page you used, from the address above it
- If the docs cover part of the question, answer that part and say what's missing
- If they don't cover it, say "Pebble's docs don't cover that." Then link to the request form: <https://github.com/mostlybirds/pebble/issues/new/choose>
- If the docs couldn't be read, pass on the reason above and don't answer from memory
- If there's no question, list what the docs cover and ask what they'd like to know
