function section(title, lines) {
  return lines.length ? `## ${title}\n\n${lines.join("\n")}\n` : "";
}

export function writeMissing({ rule, detail, fix = rule.fix }) {
  return [
    `- [ ] **${rule.name}** (${rule.id})`,
    ...(detail ? [`  - Found: ${detail}`] : []),
    `  - Why: ${rule.why}`,
    `  - Fix: ${fix}`,
  ].join("\n");
}

export function writeUnknown({ rule, detail }) {
  return `- [ ] **${rule.name}**: ${detail}.`;
}

export function writeReport(name, branch, results) {
  const withStatus = (status) =>
    results.filter((result) => result.status === status);
  const missing = withStatus("missing");
  const unknown = withStatus("unknown");

  const skipped = [
    ...withStatus("notNeeded").map(
      ({ rule, detail }) => `- ${rule.name}: ${detail}`,
    ),
    ...withStatus("excepted").map(
      ({ rule }) => `- ${rule.name}: Skipped with --except ${rule.id}.`,
    ),
  ];
  const settings = new Set(
    withStatus("notOffered").map(({ setting }) => setting),
  );
  if (settings.size) {
    const list = new Intl.ListFormat("en").format(settings);
    skipped.push(`- Private repo: ${list} not checked`);
  }

  const sections = [
    section(`Missing: ${missing.length}`, missing.map(writeMissing)),
    section(`Couldn't check: ${unknown.length}`, unknown.map(writeUnknown)),
    section(
      "In place",
      withStatus("ok").map(
        ({ rule, detail }) =>
          `- [x] ${rule.name}${detail ? ` (${detail})` : ""}`,
      ),
    ),
    section("Not checked", skipped),
  ];

  let ending = "Nothing is missing.";
  if (missing.length) {
    ending =
      "To fix these, paste this list to Claude in this repo. Read each GitHub change before you say yes.";
  } else if (unknown.length) {
    ending = "Nothing else is missing, but some rules couldn't be checked.";
  }
  const title = `# Pebble check${name ? `: ${name}` : ""}`;
  const source = `Files come from the last commit${branch ? ` on ${branch}` : ""}, because that's what a cloud session gets.`;
  return `${[title, source, ...sections.filter(Boolean), ending].join("\n\n").replace(/\n{3,}/g, "\n\n")}\n`;
}
