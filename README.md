# Pebble

[![CI](https://img.shields.io/github/actions/workflow/status/mostlybirds/pebble/ci.yml?branch=main&event=push&label=CI&labelColor=434f5e)](https://github.com/mostlybirds/pebble/actions/workflows/ci.yml)

A starter kit for people who build features: one command, and your repo is ready to ship. Every nest starts with a pebble.

**It isn't ready to use yet.** It can't set up a repo, and it isn't on npm. One part works today: a [check that keeps comments short](docs/comments.md).

## Work on Pebble

Install [Node.js](https://nodejs.org/) 24 or newer. Then:

```sh
npm ci --ignore-scripts
node bin/pebble.js
```

Run the checks before you push:

```sh
npm test
npm run lint
```

PRs need the check called `pebble / check`. Its name never changes, because GitHub would leave every open PR waiting for the old one.
