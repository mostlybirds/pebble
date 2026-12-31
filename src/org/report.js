import { writeMissing, writeUnknown } from "../check/report.js";

const withStatus = ({ results }, status) =>
  results.filter((result) => result.status === status);

export const isFine = (repo) =>
  !withStatus(repo, "missing").length && !withStatus(repo, "unknown").length;

// Private names stay out of public logs
function hide(repo, index) {
  return {
    name: `Private repo ${index + 1}`,
    results: repo.results.map(({ rule, status }) => ({
      rule,
      status,
      detail:
        status === "unknown"
          ? "Run pebble org on your own computer to see why"
          : undefined,
    })),
  };
}

function writeRepo(repo) {
  const lines = [
    ...withStatus(repo, "missing").map(writeMissing),
    ...withStatus(repo, "unknown").map(writeUnknown),
  ];
  return `## ${repo.name}\n\n${lines.join("\n")}`;
}

export function writeOrgReport(owner, repos, { exceptions, isPublic }) {
  const privates = repos.filter(({ isPrivate }) => isPrivate);
  const shown = repos.map((repo) =>
    isPublic && repo.isPrivate ? hide(repo, privates.indexOf(repo)) : repo,
  );
  const good = shown.filter(isFine);
  const bad = shown.filter((repo) => !isFine(repo));
  const parts = [
    `# Pebble check: ${owner}`,
    `Repos checked: ${repos.length}. In place: ${good.length}. Need a fix: ${bad.length}.`,
    ...bad.map(writeRepo),
  ];
  if (good.length) {
    const lines = good.map(({ name }) => `- [x] ${name}`);
    parts.push(`## In place\n\n${lines.join("\n")}`);
  }
  if (repos.some(({ results }) => results.some((one) => one.isPartial))) {
    parts.push(
      "## Not checked\n\n- Who can bypass the branch and tag rules, apart from you. Only an admin can see that, so run pebble org as one now and then",
    );
  }
  if (exceptions.length) {
    const lines = exceptions.map(
      ({ rule, repo, reason }) =>
        `- ${rule} (${repo ?? "every repo"}): ${reason}`,
    );
    parts.push(`## Exceptions\n\n${lines.join("\n")}`);
  }
  if (bad.length) {
    const isHidden = isPublic && !privates.every(isFine);
    const more = isHidden
      ? " To see the private repos' names, run pebble org on your own computer."
      : "";
    parts.push(
      `Run pebble org --fix to fix the GitHub settings. Fix the files in a PR.${more}`,
    );
  }
  return `${parts.join("\n\n")}\n`;
}
