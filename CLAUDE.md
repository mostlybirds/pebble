# CLAUDE.md

Pebble is a starter kit and a set of checks for GitHub repos. Overview and commands: [README](./README.md). Jira: project `BIRD`.

- Run `npm test` and `npm run lint` before you push
- Any repo can use this. Nothing in `src` or `template` names one person, organization or project's own rules
- Every rule lives in `src/check/rules.js`. Mark one `isOptional` if it doesn't suit everyone
- `pebble check` never changes anything. Every other change to a repo or to GitHub is shown first and needs a yes
- Workflows called by other repos check out Pebble at `job.workflow_sha`. A new permission or input there changes what every caller has to trust, so ask first
- Never rename the checks called `pebble / check` and `check`
- `site` is the page at [mostlybirds.dev/pebble](https://mostlybirds.dev/pebble/). Merging to `main` publishes it. Its text follows [the Mostly Birds voice](https://github.com/mostlybirds/.github/blob/main/docs/voice.md)
- Comments are a label of up to five words, or a pointer to a file or link
- `main` only changes through a PR. Ask before you merge one, however you do it
