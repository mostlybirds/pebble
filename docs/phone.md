# Code from a phone

Claude can work on your app in the cloud, so your computer can be off. [Set up the app](setup.md) on a computer first.

## Start

1. Connect GitHub to Claude at [claude.ai/code](https://claude.ai/code). You only do this once.
2. In the Claude app, open **Code**. If it isn't there, your Claude plan may not include it.
3. Pick your repo, and say what you want to change.
4. Ask Claude to open a PR.
5. Read the PR on GitHub, and merge it once its checks pass.

To ask about Pebble, type `/pebble` and your question in the same place.

## What keeps it safe

A cloud session only knows what's in the repo, not what's on your computer. Pebble puts its rules in the repo, so they work there too:

- Claude has to ask before it merges or pushes to `main`
- If you turned on the GitHub settings, a PR can't merge until its checks pass

## What you can't do from a phone

Setting up a new app and updating the files Pebble copied both need a computer. You can merge Dependabot's PRs from a phone.
