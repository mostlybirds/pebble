# Use it every day

Every change goes through a PR. Merging it puts the change live.

## Make a change

Ask Claude for what you want, or do it yourself:

1. Make a branch named for the change, like `fix/login-button`. A ticket key on its own works too, like `ABC-123`.
2. Run `npm run dev` to see the app while you change it.
3. Run `npm run check` before you push. It runs the linter, types, tests and build.
4. Open a PR. Start the description with "In this PR I:", then a short list of what changed.
5. Merge it once `pebble / check` and `app` pass.

If GitHub Pages is on, the change is live a few minutes after you merge.

## What Claude can and can't do

Claude reads the rules in `CLAUDE.md` and `.github/CONTRIBUTING.md`. It can write code and open PRs, and it has to ask you before it merges or pushes to `main`.

To teach Claude something about your app, add it to `CLAUDE.md`.

## Undo a change

Open the merged PR on GitHub, select **Revert**, and merge the PR it makes. The old version goes live again.

## Turn a rule off

These rules are on from the start. To turn one off, set it to `false` in `pebble.json`:

- `comments`: comments in Terraform, Python and YAML files are [short](comments.md)
- `branch-name`: branches are named for the change
- `commit-title`: commit titles start with a capital letter, have 72 characters or fewer, and don't end with a period
- `pr-opener`: PR descriptions start with "In this PR I:"

`pebble.json` doesn't cover GitHub's own settings. Change those on GitHub, in your repo's Settings.
