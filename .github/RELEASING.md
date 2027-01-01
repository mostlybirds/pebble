# Release Pebble

Run Actions > Release on `main`. It publishes the same version to npm, then GitHub. Pick:

- **Patch:** a fix
- **Minor:** something new that nobody has to act on
- **Major:** people have to edit their own files

Leave **test release** on for a version like `v1.0.0-rc.1`, which npm only gives to people who ask for `@next`. Turn it off for the real one.

If a run fails, use **Re-run failed jobs**.

npm only trusts the workflow called `release.yml`, in the environment called `release`. Renaming either one stops releases.

## Go back to an older version

```sh
npm dist-tag add @mostlybirds/pebble@<good> latest
npm deprecate @mostlybirds/pebble@<bad> "Use <good> instead"
```

Set the good release as the latest on GitHub, and revert the update PR in each repo that took the bad one. Then release a fix.
