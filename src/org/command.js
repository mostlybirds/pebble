import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findRepo } from "../git.js";
import { callGitHub } from "../github.js";
import { openPrompt } from "../setup/prompt.js";
import { fixSettings } from "./fix.js";
import { isFine, writeOrgReport } from "./report.js";
import { clone, inspect, listRepos } from "./repos.js";
import { checkExceptions, readOrgSettings, settingsFile } from "./settings.js";

async function readRepos(settings, tools) {
  const all = await listRepos(tools.github, settings);
  checkExceptions(settings, all);
  // Archived repos can't change
  const repos = all.filter(({ archived }) => !archived);
  if (!repos.length) {
    throw new Error(
      `Your GitHub access doesn't show any repos in ${settings.owner}.`,
    );
  }
  return Promise.all(repos.map((repo) => inspect(repo, settings, tools)));
}

export async function runOrg({ wantsFix = false, ...changes } = {}) {
  const tools = {
    root: findRepo() ?? ".",
    github: (path, change) => callGitHub(".", path, change),
    copy: clone,
    say: (text) => process.stdout.write(text),
    ...changes,
    isPublic: changes.isPublic ?? Boolean(process.env.GITHUB_ACTIONS),
  };
  try {
    const path = join(tools.root, settingsFile);
    if (!existsSync(path)) {
      throw new Error(
        `There's no ${settingsFile} here. See https://github.com/mostlybirds/pebble/blob/main/docs/org.md`,
      );
    }
    const settings = readOrgSettings(readFileSync(path, "utf8"));
    const repos = await readRepos(settings, tools);
    if (!wantsFix) {
      const { owner, exceptions } = settings;
      const options = { exceptions, isPublic: tools.isPublic };
      tools.say(writeOrgReport(owner, repos, options));
      return repos.every(isFine) ? 0 : 1;
    }
    if (tools.isPublic) {
      throw new Error("Run --fix on your own computer, not in a workflow.");
    }
    const prompt = tools.prompt ?? openPrompt();
    try {
      return await fixSettings(repos, { github: tools.github, prompt });
    } finally {
      prompt.close();
    }
  } catch (error) {
    console.error(`Nothing was checked. ${error.message}`);
    return 1;
  }
}
