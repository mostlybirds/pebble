import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readExtra } from "./files.js";
import { explainPr } from "./pr.js";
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
  if (hasMetrics(root) || !existsSync(join(root, appFile))) return [];
  prompt.say(
    "\nChickadee adds a page at /metrics that charts how long your checks take and how often they pass. It's free and updates every day.",
  );
  if (!(await prompt.confirm("Add the metrics page?"))) return [];
  return updateFiles(root, readExtra("metrics"), prompt);
}

async function offerReview(root, prompt) {
  if (hasReview(root)) return [];
  prompt.say(
    "\nClaude can review each new PR and leave comments. This costs money: it needs a paid Anthropic API key, and each review stops at about $0.50. It can also edit a PR's title and description, but it can't change code.",
  );
  if (!(await prompt.confirm("Add Claude review?"))) return [];
  writeAll(root, readExtra("review"));
  return [reviewFile];
}

// Repeats until each one works
async function explainNextSteps(root, { full_name: name, isSite }, tools) {
  const { github, prompt, isOnline } = tools;
  if (isSite && hasMetrics(root)) {
    const { body } = await github(`repos/${name}/pages`);
    if (body && !(await isOnline(`${body.html_url}metrics/`))) {
      prompt.say(
        "\nYour metrics page hasn't started yet. Do these once, in order:\n\n  1. Merge the PR that adds the page, and wait for its run on main. A red X is normal this time, because there's no history yet.\n  2. Start the history: gh workflow run app.yml -f start-new-history=true\n  3. When that run ends, wait 10 minutes before you merge anything else.",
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

export async function offerExtras(root, repo, changed, tools) {
  const { body } = await tools.github(repo);
  if (!body) return false;
  const isSite = body.has_pages && !body.private;
  const files = [
    ...changed,
    ...(isSite ? await offerMetrics(root, tools.prompt) : []),
    ...(await offerReview(root, tools.prompt)),
  ];
  const needsPr = explainPr(root, files, tools.prompt);
  await explainNextSteps(root, { ...body, isSite }, tools);
  return needsPr;
}
