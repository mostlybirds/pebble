# Pebble

![A blue pebble in a nest, on a butter wrapper](site/icon.svg)

A free starter kit for people who build features: one command, and your repo is ready to ship. Every nest starts with a pebble.

```sh
npx github:mostlybirds/pebble my-app
```

Pebble isn't on npm yet, so this runs it from GitHub. Install [Node.js, Git and the GitHub CLI](docs/setup.md#before-you-start) first.

**See it:** [mostlybirds.dev/pebble](https://mostlybirds.dev/pebble/)

[![CI](https://img.shields.io/github/actions/workflow/status/mostlybirds/pebble/ci.yml?branch=main&event=push&label=CI&labelColor=434f5e)](https://github.com/mostlybirds/pebble/actions/workflows/ci.yml)

## What you get

Pebble asks before every change. You can say yes to:

- A React and TypeScript app with linting, tests and rules for Claude
- A GitHub repo that puts the app online each time a PR merges
- GitHub settings that protect the main branch
- A page at `/metrics` that charts your checks, from [Chickadee](https://github.com/mostlybirds/chickadee)
- Claude review on each PR, which needs your own paid API key

Run it again in the app to finish a step you skipped, or to update the files Pebble copied.

Then ask Claude about it. In the app, type `/pebble` and your question, and it answers from [the docs](docs/README.md).

It can also check a repo you already have, without changing anything:

- `npx github:mostlybirds/pebble check` lists what the repo is missing before Claude can work in it safely
- [A check that keeps comments short](docs/comments.md)
- [One set of rules for every repo you own](docs/org.md)

## Ask for something

[Requests are welcome](https://github.com/mostlybirds/pebble/issues/new/choose). Pull requests aren't, because one person looks after this.

## Work on Pebble

Install [Node.js](https://nodejs.org/) 24 or newer. Then:

```sh
npm ci --ignore-scripts
node bin/pebble.js --help
```

Run the checks before you push:

```sh
npm test
npm run lint
```

If you changed the docs or the `/pebble` command, commit, push your branch, then run `npm run ask`. It asks Claude every question in `test/questions.json`, and uses your own Claude plan.

PRs need the check called `pebble / check`. Its name never changes, because GitHub would leave every open PR waiting for the old one.

To publish a new version, see [how to release Pebble](.github/RELEASING.md).

## Built with AI

I build this with Claude Code as a coding assistant. I make the design decisions, review the changes, and own the result.
