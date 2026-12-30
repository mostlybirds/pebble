# CLAUDE.md

## What this repo is

__name__, a React and TypeScript app. It goes live on GitHub Pages when a PR merges.

## Commands

- `npm run dev`: run the app
- `npm run check`: lint, types, tests and build. Run it before you push
- `npm run fix`: fix formatting and simple lint problems

## Rules

- Branches, commits and PRs: [CONTRIBUTING.md](.github/CONTRIBUTING.md)
- `main` only changes through a PR. A person decides when to merge
- Comments in YAML, Python and Terraform are a label of up to five words, or `See <file or https link>`
- Test what people see and do, not how the code works
- Never commit passwords, keys or `.env` files
- A hook and a check enforce most of this. If one stops you, fix the problem. Only a person turns a rule off, in `pebble.json`
