# Fix a problem

Start with the red check on your PR. Open it to see what went wrong, or paste the message to Claude and ask for a fix.

## `pebble / check` failed

The message says which rule it was and how to fix it:

- **The branch needs a clearer name:** rename it, then open a new PR from it
- **The title has a problem:** for the PR's title, edit it on GitHub. For a commit's title, ask Claude to reword the commit
- **The PR description is missing its opener:** start it with "In this PR I:", then a list
- **A comment is too long:** make it a label of up to five words, or a pointer to a file or link

You can also [turn a rule off](everyday.md#turn-a-rule-off).

## `app` failed

Run `npm run check` to see the same problem on your computer. `npm run fix` takes care of formatting and simple lint problems.

## The PR can't merge, but nothing is red

It may be waiting for an approval. GitHub won't let you approve your own PR, so if you work alone, turn off the required approval. It's in **Settings > Rules > Rulesets**, in the one called `Pebble`.

## The site isn't online

1. In **Settings > Pages**, check that the source is **GitHub Actions**. On GitHub's free plan, a private repo can't have a site.
2. In the **Actions** tab, open the newest **App** run on `main`. If it failed, its message says why.
3. If you've just turned Pages on, select **Run workflow** there to put the app online.

## The metrics page isn't there

Merge the PR that adds it, and wait for its run on `main`. A red X is normal this time, because there's no history yet. Then run this in the app's folder, and when that run ends, wait 10 minutes before you merge anything else:

```sh
gh workflow run app.yml -f start-new-history=true
```

Only do this once, because it erases the saved history.

## Claude didn't review a PR

It needs a repo secret called `ANTHROPIC_API_KEY`. It also skips drafts, PRs from forks or bots, and PRs that only change Markdown files.

## Setup stopped partway

Fix what the message says, then run `npx github:mostlybirds/pebble` in the app's folder. It picks up where it stopped.

- **GitHub refused the workflows:** run `gh auth refresh --scopes workflow` first
- **The folder already has files in it:** pick another name

## Windows says running scripts is disabled

PowerShell blocks the script version of `npx` and `npm`. Nothing is wrong with Pebble or your computer. Add `.cmd` to use the version it allows:

```sh
npx.cmd github:mostlybirds/pebble
```

Do the same for `npm`, like `npm.cmd run check`. You don't need to change any security settings.

## `/pebble` can't read the docs

It gets them from `raw.githubusercontent.com`. In a cloud session, check that the environment's network access allows that address. If your version of Pebble is from before the docs, [update it](updating.md).

## Something else

[Tell us what's broken](https://github.com/mostlybirds/pebble/issues/new/choose).
