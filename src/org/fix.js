import { turnOn } from "../setup/settings.js";

function planFor(repo, github) {
  const target = {
    github,
    repo: `repos/${repo.name}`,
    hasFile: repo.hasFile,
    tags: repo.tags,
  };
  const missing = repo.results.filter(({ status }) => status === "missing");
  return missing.map(({ rule }) => {
    const setting = turnOn[rule.id];
    return { repo, rule, setting, target, change: setting?.change(target) };
  });
}

function sayByRepo(prompt, title, items, write) {
  if (!items.length) return;
  prompt.say(`\n${title}`);
  for (const repo of new Set(items.map((item) => item.repo))) {
    prompt.say(`\n${repo.name}`);
    for (const item of items.filter((other) => other.repo === repo)) {
      prompt.say(`- ${write(item)}`);
    }
  }
}

export async function fixSettings(repos, { github, prompt }) {
  const plan = repos.flatMap((repo) => planFor(repo, github));
  const changes = plan.filter(({ change }) => change);
  const byHand = plan.filter(({ change }) => !change);
  const unknown = repos.flatMap((repo) =>
    repo.results
      .filter(({ status }) => status === "unknown")
      .map(({ rule, detail }) => ({ repo, rule, detail })),
  );

  sayByRepo(
    prompt,
    "Couldn't check:",
    unknown,
    ({ rule, detail }) => `${rule.name}: ${detail}.`,
  );
  sayByRepo(
    prompt,
    "Pebble can't fix these for you:",
    byHand,
    ({ rule }) => `${rule.name}: ${rule.fix}`,
  );
  const isUnfinished = byHand.length > 0 || unknown.length > 0;
  if (!changes.length) {
    prompt.say("\nThere are no GitHub settings to change.");
    return isUnfinished ? 1 : 0;
  }

  sayByRepo(
    prompt,
    "Pebble will change these GitHub settings:",
    changes,
    ({ change }) => `${change}.`,
  );
  if (!(await prompt.confirm(`\nMake these changes? (${changes.length})`))) {
    prompt.say("Nothing changed.");
    return 1;
  }

  let failures = 0;
  for (const { repo, rule, setting, target } of changes) {
    try {
      await setting.run(target);
      prompt.say(`Done: ${repo.name}, ${rule.id}`);
    } catch (error) {
      failures += 1;
      prompt.say(
        `Not done: ${repo.name}, ${rule.id}. ${error.message}.\n${rule.fix}`,
      );
    }
  }
  prompt.say("\nRun pebble org to check again.");
  return failures || isUnfinished ? 1 : 0;
}
