# The comment check

Comments go stale, and nothing tests them. So in Terraform, Python and YAML files, a comment is one line of its own that says where something is:

- a label of up to five words: `# Sign-in form`
- a pointer to a file in the repo or an https link: `# See docs/why.md`

These are fine too: a Checkov `skip` comment with a reason, a zizmor `ignore` comment and the version after a pinned action.

## Turn it on

Add this job to a workflow that runs on PRs, with the full SHA of a [Pebble commit](https://github.com/mostlybirds/pebble/commits/main):

```yaml
jobs:
  comments:
    permissions:
      contents: read
    uses: mostlybirds/pebble/.github/workflows/comments.yml@<commit>
```

To run the same check on your computer, you need [Node.js](https://nodejs.org/) 24 or newer:

```sh
npx "github:mostlybirds/pebble#<commit>" comments
```

## A second shared rule?

Not yet. Add one only once it has been copied twice and no linter or GitHub setting covers it.
