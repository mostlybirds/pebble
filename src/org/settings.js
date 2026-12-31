import { rules } from "../check/rules.js";

export const settingsFile = "pebble-org.json";

function isText(value) {
  return typeof value === "string" && value.trim() !== "";
}

function findProblem({ organization, account, rules: extras, exceptions }) {
  const owners = [organization, account].filter((name) => name !== undefined);
  if (owners.length !== 1 || !/^[A-Za-z0-9-]+$/.test(owners[0])) {
    return 'needs one name: "organization": "birds", or "account": "robin" for a personal account';
  }
  if (!Array.isArray(extras) || !Array.isArray(exceptions)) {
    return 'needs "rules" and "exceptions" to be lists';
  }
  const optional = rules.filter((rule) => rule.isOptional).map(({ id }) => id);
  if (!extras.every((id) => optional.includes(id))) {
    return `has a rule under "rules" that Pebble doesn't know. Use any of these: ${optional.join(", ")}`;
  }
  for (const [index, exception] of exceptions.entries()) {
    const place = `has a problem in exception ${index + 1}:`;
    if (!rules.some(({ id }) => id === exception?.rule)) {
      return `${place} Pebble has no rule with that name`;
    }
    if (!isText(exception.reason)) return `${place} it needs a reason`;
    if (exception.repo !== undefined && !isText(exception.repo)) {
      return `${place} "repo" should be a repo's name. Leave it out to cover every repo`;
    }
  }
  return undefined;
}

export function readOrgSettings(source) {
  let settings;
  try {
    settings = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error(`${settingsFile} isn't valid JSON.`);
  }
  const found = { rules: [], exceptions: [], ...settings };
  const problem = findProblem(found);
  if (problem) throw new Error(`${settingsFile} ${problem}.`);

  const ids = rules
    .filter(({ id, isOptional }) => !isOptional || found.rules.includes(id))
    .map(({ id }) => id);
  return { ...found, owner: found.organization ?? found.account, ids };
}

// Never repeats the name
export function checkExceptions({ exceptions }, repos) {
  const names = repos
    .filter((repo) => !repo.private && !repo.archived)
    .map(({ name }) => name);
  const index = exceptions.findIndex(
    ({ repo }) => repo !== undefined && !names.includes(repo),
  );
  if (index === -1) return;
  throw new Error(
    `Exception ${index + 1} in ${settingsFile} names a repo that isn't a public one in use here. Fix the name or remove the exception. Never name a private repo in that file.`,
  );
}
