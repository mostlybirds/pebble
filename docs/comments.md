# The comment check

Comments go stale, and nothing tests them. So in Terraform, Python and YAML files, a comment is one line of its own that says where something is:

- a label of up to five words: `# Sign-in form`
- a pointer to a file in the repo or an https link: `# See docs/why.md`

Checkov skips with a reason, zizmor ignores and the version after a pinned action are fine too.

## Turn it on

Add this job to a workflow that runs on PRs, with the version and full commit SHA of a [Pebble release](https://github.com/mostlybirds/pebble/releases):

```yaml
jobs:
  comments:
    permissions:
      contents: read
    uses: mostlybirds/pebble/.github/workflows/comments.yml@<commit> # <version>
```

To run the same check on your computer, you need [Node.js](https://nodejs.org/) 24 or newer:

```sh
npx "@mostlybirds/pebble@<version>" comments
```

## A second shared rule?

Not yet. Add one only once it has been copied twice and no linter or GitHub setting covers it.
