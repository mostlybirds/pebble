# Set up an app

You need a computer for this part. After that, [a phone is enough](phone.md).

## Before you start

1. Install [Node.js](https://nodejs.org/) 24.15 or newer, and [Git](https://git-scm.com/).
2. Install the [GitHub CLI](https://cli.github.com), then sign in with `gh auth login`. Pebble uses the account you're signed in to. With more than one, `gh auth switch` changes it.

Pebble is free. So is everything it turns on, except Claude review.

## Make the app

Pebble isn't on npm yet, so run it from GitHub:

```sh
npx github:mostlybirds/pebble my-app
```

If Windows says running scripts is disabled, [use `npx.cmd` instead](problems.md#windows-says-running-scripts-is-disabled).

It asks before every change, in this order:

1. **Who approves changes.** This person or team goes in `.github/CODEOWNERS`.
2. **The files.** You get a React and TypeScript app, tests, linting and rules for Claude.
3. **The GitHub repo.** You pick who owns it, and whether it's public or private.
4. **GitHub Pages.** This puts your app online for free, at an address like `https://your-name.github.io/my-app/`.
5. **GitHub settings.** Each one protects your main branch or your secrets, and Pebble says why it matters.
6. **Extras.** You can add a metrics page and Claude review.

If you say no or something fails, run `npx github:mostlybirds/pebble` in the app's folder to finish. It only asks about what's left.

## Public or private?

Anyone can read a public repo. On GitHub's free plan, a private one can't have a live site, or a rule that protects its main branch. With a paid plan, a private repo can have both, but the site is still public.

## The extras

- **Metrics page:** [Chickadee](https://github.com/mostlybirds/chickadee) adds a page at `/metrics` that charts how long your checks take and how often they pass. It's free, and needs a public repo with GitHub Pages.
- **Claude review:** Claude comments on each new PR. It needs a paid Anthropic API key, and each review stops at about $0.50. Add the key yourself as a repo secret called `ANTHROPIC_API_KEY`. Never paste it into a chat.

## Already have a repo?

Pebble only sets up new apps. In a repo you already have, this lists what's missing and changes nothing:

```sh
npx github:mostlybirds/pebble check
```
