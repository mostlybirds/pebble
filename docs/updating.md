# Update Pebble

Pebble has two parts, and they update in different ways. Nothing changes until you say yes.

## The check

`.github/workflows/pebble.yml` says which version of Pebble checks your PRs. Each week, Dependabot looks for newer versions of everything your app uses, and opens a PR if it finds any. Merge that PR to update.

`/pebble` answers from the docs for the same version, so they update together.

## The files in your repo

Pebble copied some files into your repo, such as `CLAUDE.md` and the workflows. To update them, make a branch, then run this in the app's folder:

```sh
npx "@mostlybirds/pebble@latest"
```

It shows what would change in each file, and asks before replacing it. If you say yes, you lose your own edits to that file, so say no to keep them. Then open a PR with the changes.

It never replaces `pebble.json`, `.github/CODEOWNERS` or your app's own code.

## Go back to an older version

Revert the PR that updated it.
