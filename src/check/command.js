import { findRepo } from "../git.js";
import { callGitHub } from "../github.js";
import { readFiles } from "./files.js";
import { readGitHub, repoPath } from "./github.js";
import { writeReport } from "./report.js";
import { rules } from "./rules.js";
import { unknown } from "./status.js";

export function checkRules(context, exceptions = [], ids = undefined) {
  const wanted = rules.filter(({ id, isOptional }) =>
    ids ? ids.includes(id) : !isOptional,
  );
  return wanted.map((rule) => {
    if (exceptions.includes(rule.id)) return { rule, status: "excepted" };
    const reason = (rule.isOnGitHub ? context.github : context.files).reason;
    if (reason) return { rule, ...unknown(reason) };
    return { rule, ...rule.check(context) };
  });
}

export async function runCheck(exceptions) {
  const ids = rules.filter((rule) => !rule.isOptional).map(({ id }) => id);
  const stranger = exceptions.find((id) => !ids.includes(id));
  if (stranger !== undefined) {
    console.error(
      `Pebble has no rule called "${stranger}". Use one of these after --except: ${ids.join(", ")}`,
    );
    return 1;
  }
  const root = findRepo();
  if (!root) {
    console.error(
      "Nothing was checked because Git couldn't find a repo here. Install Git if you don't have it, then run this inside a repo.",
    );
    return 1;
  }

  const github = await readGitHub(
    (path) => callGitHub(root, path),
    repoPath(root),
  );
  const files = readFiles(root);
  const results = checkRules({ files, github }, exceptions);
  process.stdout.write(writeReport(github.name, files.branch, results));
  const isFine = results.every(
    ({ status }) => status !== "missing" && status !== "unknown",
  );
  return isFine ? 0 : 1;
}
