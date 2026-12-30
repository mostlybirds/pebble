import { findPythonComments } from "./python.js";
import { findTerraformComments } from "./terraform.js";
import { findYamlComments } from "./yaml.js";

const reminder = /^(?:TODO|FIXME|HACK|XXX|NOTE)\b/;
const label =
  /^\p{Lu}[\p{L}\p{M}\p{N}_'&/.-]*(?: [\p{L}\p{M}\p{N}_'&/.-]+){0,4}(?<!\.)$/u;
const divider = /^--- (.+?) -+$/;
const pointer = /^See (\S+)$/;
const checkovSkip = /^checkov:skip=\w+:\S/;
const version = /^v?\d[\w.-]*$/;
const zizmorIgnore = /^zizmor: ignore\[[\w,-]+\]$/;

const languages = [
  {
    files: /\.tf$/,
    find: findTerraformComments,
    isException: ({ text, before, isBlock }) =>
      !isBlock && !before && checkovSkip.test(text),
  },
  {
    files: /\.py$/,
    find: findPythonComments,
    isException: ({ line, text }) => line === 1 && text.startsWith("!"),
  },
  {
    files: /\.ya?ml$/,
    find: findYamlComments,
    isException: ({ text, before }) =>
      zizmorIgnore.test(text) || (before.includes("@") && version.test(text)),
  },
];

const help =
  'Use a label of up to five words, or "See <file or https link>". A label starts with a capital letter, has no period at the end, and uses no other punctuation than \' & / . - and _. Put how it works in names, and why in a doc.';

// First thing to fix
function problemWith(comment, previousEnd, hasFile) {
  const { text, line, endLine, before, isBlock } = comment;
  if (isBlock) return `Start the comment with # instead of /*. ${help}`;
  if (before) return `Move the comment to its own line. ${help}`;
  if (line === previousEnd + 1 || endLine !== line) {
    return `Keep the comment to one line. ${help}`;
  }
  if (reminder.test(text)) {
    return "Move this reminder to an issue, and remove the comment.";
  }
  const target = pointer.exec(text)?.[1];
  if (target) {
    if (/^https:\/\/\S/.test(target) || hasFile(target)) return undefined;
    return `${target} isn't in this repo. Fix the path, starting from the top folder of the repo, or remove the comment.`;
  }
  return label.test(text.replace(divider, "$1")) ? undefined : help;
}

export function isCheckedFile(file) {
  return languages.some(({ files }) => files.test(file));
}

export function checkComments(file, source, hasFile) {
  const { find, isException } = languages.find(({ files }) => files.test(file));
  const text = source.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
  const problems = [];
  let previousEnd = -1;
  for (const comment of find(text)) {
    if (isException(comment)) continue;
    const message = problemWith(comment, previousEnd, hasFile);
    previousEnd = comment.before ? -1 : comment.endLine;
    if (message) problems.push({ line: comment.line, message });
  }
  return problems;
}
