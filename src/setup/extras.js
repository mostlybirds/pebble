import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readExtra } from "./files.js";
import { updateFiles, writeAll } from "./write.js";

const appFile = ".github/workflows/app.yml";
const reviewFile = ".github/workflows/claude-review.yml";

function hasMetrics(root) {
  const file = join(root, appFile);
  return existsSync(file) && /mostlybirds\/chickadee/.test(readFileSync(file));
}

const hasReview = (root) => existsSync(join(root, reviewFile));

export const readReview = (root) =>
  hasReview(root) ? readExtra("review") : {};

async function offerMetrics(root, prompt) {
  if (hasMetrics(root) || !existsSync(join(root, appFile))) return false;
  prompt.say(
    "\nChickadee adds a page at /metrics that charts how long your checks take and how often they pass. It's free and updates every day.",
  );
  if (!(await prompt.confirm("Add the metrics page?"))) return false;
  return (await updateFiles(root, readExtra("metrics"), prompt)) > 0;
}

async function offerReview(root, prompt) {
  if (hasReview(root)) return false;
  prompt.say(
    "\nClaude can review each new PR and leave comments. This costs money: it needs a paid Anthropic API key, and each review stops at about $0.50. It can also edit a PR's title and description, but it can't change code.",
  );
  if (!(await prompt.confirm("Add Claude review?"))) return false;
  writeAll(root, readExtra("review"));
  return true;
}

// Repeats until each one works
async function explainNextSteps(root, { full_name: name, isSite }, tools) {
  const { github, prompt, isOnline } = tools;
  if (isSite && hasMetrics(root)) {
    const { body } = await github(`repos/${name}/pages`);
    if (body && !(await isOnline(`${body.html_url}metrics/`))) {
      prompt.say(
        "\nYour metrics page hasn't started yet. Merge the PR that adds it. That run fails, because there's no history yet. Then run this, and wait 10 minutes after it finishes before you merge anything else:\n\n  gh workflow run app.yml -f start-new-history=true",
      );
    }
  }
  if (!hasReview(root)) return;
  const key = await github(`repos/${name}/actions/secrets/ANTHROPIC_API_KEY`);
  if (key.body) return;
  prompt.say(
    `\nClaude review starts once you add your API key. Add it yourself as a secret called ANTHROPIC_API_KEY, at https://github.com/${name}/settings/secrets/actions/new. Don't paste it anywhere else, including here.`,
  );
}

export async function offerExtras(root, repo, tools) {
  const { body } = await tools.github(repo);
  if (!body) return;
  const isSite = body.has_pages && !body.private;
  const added = [
    isSite && (await offerMetrics(root, tools.prompt)),
    await offerReview(root, tools.prompt),
  ];
  if (added.some(Boolean)) {
    tools.prompt.say("\nOpen a PR with the new files, and merge it.");
  }
  await explainNextSteps(root, { ...body, isSite }, tools);
}
