# Contributing

You need [Node.js](https://nodejs.org) 24 or newer.

```sh
npm ci
npm run dev
```

Before you push, run `npm run check`.

## Branches

Use a kind of change and a few words, like `fix/login-button`. If you have a ticket, use its key on its own, like `ABC-123`.

## Commits

- Start the title with a capital letter, or with the ticket's key: `ABC-123 Add a login button`. Keep it to 72 characters, with no period at the end
- One commit per ticket, with the key and all of its code
- Docs and unrelated fixes can join the PR as their own commits, without the key
- Squash follow-up fixes into the commit they belong to before a review or merge

## Pull requests

- Start the description with "In this PR I:", then a short list of what changed
- `pebble / check` and `app` have to pass before a PR can merge
- Merging puts the change live

## Turn a rule off

Every rule is on. To turn one off, set it to `false` in [`pebble.json`](../pebble.json).
