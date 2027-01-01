# One set of rules for every repo

`pebble org` runs Pebble's check on every repo that a GitHub organization or personal account owns, new ones too.

## Set it up

Put `pebble-org.json` in a repo, such as your organization's `.github`:

```json
{
  "organization": "your-organization",
  "rules": ["license", "code-owners"],
  "exceptions": [
    { "rule": "license", "repo": "logo", "reason": "It only holds artwork" }
  ]
}
```

- For a personal account, use `"account": "your-name"` in place of `organization`.
- `rules` adds to the ones in `pebble check`. Pick from `issues`, `license`, `code-owners`, `owner-approval` and `collaborator-prs`.
- `exceptions` skips a rule in one repo, or in all of them without `repo`. Never name a private repo in a public file.
- With `owner-approval`, add an exception for `approval`, which doesn't let admins bypass it.

## Check every day

1. As the owner, make a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for all repositories, with read-only Administration and Contents.
2. Save it as a repo secret called `ORG_READ_TOKEN`.
3. Add this workflow, with the version and full commit SHA of a [Pebble release](https://github.com/mostlybirds/pebble/releases):

```yaml
name: Organization

on:
  schedule:
    - cron: "17 13 * * *"
  workflow_dispatch:

permissions: {}

jobs:
  organization:
    permissions:
      contents: read
    uses: mostlybirds/pebble/.github/workflows/org.yml@<commit> # <version>
    secrets:
      token: ${{ secrets.ORG_READ_TOKEN }}
```

The log hides private repos' names. If the token can't see who else can bypass a rule, the report says so.

## Fix the settings

Sign in to the [GitHub CLI](https://cli.github.com) as an admin, then run this next to `pebble-org.json`. It lists every change and asks before making them:

```sh
npx "@mostlybirds/pebble" org --fix
```
