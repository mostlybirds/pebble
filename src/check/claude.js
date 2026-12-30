import {
  cloudProblem,
  coversMerges,
  guardsMerges,
  listHooks,
} from "./hooks.js";
import { missing, notNeeded, ok, unknown } from "./status.js";

export const settingsFile = ".claude/settings.json";
const guides = ["CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md"];
const personalImport =
  /(?:^|\s)@(?:~[\\/]|[A-Za-z]:[\\/]|\/(?:Users|home)\/)\S+/;

function readSettings(files) {
  const source = files.read(settingsFile);
  if (source === undefined) return { settings: {} };
  try {
    const settings = JSON.parse(source);
    if (settings?.constructor === Object) return { settings };
  } catch {}
  return { settings: {}, isBroken: true };
}

export function checkGuide({ files }) {
  const guide = guides.find((path) => files.read(path)?.trim());
  if (!guide) {
    const local = guides.find((path) => files.isOnlyHere(path));
    return missing(
      local && `${local} is on this computer but isn't committed.`,
    );
  }
  const text = files.read(guide).replace(/```[\s\S]*?```|`[^`\n]*`/g, "");
  const personal = personalImport.exec(text)?.[0].trim();
  return personal
    ? missing(`${guide} loads ${personal}, a path on somebody's own computer.`)
    : ok(guide);
}

export function checkSettings({ files }) {
  if (files.isOnlyHere(settingsFile)) {
    return missing(`${settingsFile} is on this computer but isn't committed.`);
  }
  if (files.read(settingsFile) === undefined) return missing();
  return readSettings(files).isBroken
    ? missing(
        `${settingsFile} isn't valid JSON, so Claude can't use it.`,
        `Correct the JSON in ${settingsFile}, and commit it.`,
      )
    : ok();
}

export function checkMergeGuard({ files }) {
  const { settings, isBroken } = readSettings(files);
  if (isBroken) return unknown(`Fix ${settingsFile} first`);

  const { ask = [], deny = [] } = settings.permissions ?? {};
  const rule = [ask, deny].flat().find((entry) => coversMerges(entry));
  if (rule) return ok(`the rule ${rule}, not tested`);

  const isGuarded =
    !settings.disableAllHooks &&
    listHooks(settings).some((hook) => guardsMerges(hook, files));
  return isGuarded ? ok("a hook that mentions merges, not tested") : missing();
}

export function checkCloudHooks({ files }) {
  const { settings, isBroken } = readSettings(files);
  if (isBroken) return unknown(`Fix ${settingsFile} first`);

  const hooks = listHooks(settings);
  if (!hooks.length) {
    return notNeeded("This repo has no Claude hooks to check.");
  }
  if (settings.disableAllHooks) {
    return missing(
      `${settingsFile} turns every hook off.`,
      `Remove disableAllHooks from ${settingsFile}, and commit it.`,
    );
  }
  const problems = hooks.flatMap((hook) => {
    const problem = cloudProblem(hook, files);
    return problem ? [`A ${hook.event} hook ${problem}.`] : [];
  });
  return problems.length
    ? missing(problems.join(" "))
    : ok("no problems found, not tested");
}
