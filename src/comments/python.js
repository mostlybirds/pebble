import { commentAt, lineEnd, lineFinder } from "./lines.js";

const stringStart = /([bfrtu]{0,2})("""|'''|"|')/iy;
const word = /[\p{L}\p{N}_]+/uy;

export function findPythonComments(source) {
  const find = lineFinder(source);
  const comments = [];
  let position = 0;

  function match(pattern) {
    pattern.lastIndex = position;
    return pattern.exec(source);
  }

  function readComment() {
    const end = lineEnd(source, position);
    comments.push(commentAt(source, find, position, end, 1));
    position = end;
  }

  function readString([opening, prefix, quote]) {
    const start = position;
    position += opening.length;
    const textStart = position;
    const isTemplate = /[ft]/i.test(prefix);
    while (position < source.length && !source.startsWith(quote, position)) {
      const next = source[position + 1];
      if (source[position] === "\\") {
        position += isTemplate && /[{}]/.test(next) ? 1 : 2;
      } else if (isTemplate && source[position] === "{") {
        position += next === "{" ? 2 : 1;
        if (next !== "{") readField();
      } else {
        position += 1;
      }
    }
    const text = source.slice(textStart, position);
    position += quote.length;
    return { start, text, isPlain: !/[bft]/i.test(prefix) };
  }

  // Braces in an f-string
  function readField() {
    let depth = 0;
    while (position < source.length) {
      const character = source[position];
      const string = match(stringStart);
      if (string) {
        readString(string);
      } else if (character === "#") {
        readComment();
      } else if (depth === 0 && /[:}]/.test(character)) {
        position += 1;
        if (character === ":") readFormat();
        return;
      } else {
        if (/[([{]/.test(character)) depth += 1;
        if (/[)\]}]/.test(character)) depth -= 1;
        position += match(word)?.[0].length ?? 1;
      }
    }
  }

  function readFormat() {
    while (position < source.length) {
      const character = source[position];
      position += 1;
      if (character === "}") return;
      if (character === "{") readField();
    }
  }

  let depth = 0;
  let statement;

  function startStatement() {
    statement = { strings: [], end: 0, hasCode: false, isHeader: false };
  }

  // Docstring check
  function endStatement() {
    const { strings, end, hasCode } = statement;
    if (strings.length && !hasCode) {
      comments.push({
        ...commentAt(source, find, strings[0].start, end, 0),
        text: strings
          .map(({ text }) => text)
          .join("")
          .trim(),
      });
    }
    startStatement();
  }

  startStatement();
  while (position < source.length) {
    const character = source[position];
    const string = match(stringStart);
    if (string) {
      const read = readString(string);
      statement.strings.push(read);
      statement.end = position;
      if (!read.isPlain) statement.hasCode = true;
    } else if (character === "#") {
      readComment();
    } else if (
      depth === 0 &&
      (/[\n;]/.test(character) || (character === ":" && statement.isHeader))
    ) {
      endStatement();
      position += 1;
    } else if (character === "\\" || /\s/.test(character)) {
      position += character === "\\" ? 2 : 1;
    } else {
      const name = match(word)?.[0];
      if (!statement.hasCode && /^(?:async|class|def)$/.test(name)) {
        statement.isHeader = true;
      }
      if (/[([{]/.test(character)) depth += 1;
      if (/[)\]}]/.test(character)) depth -= 1;
      if (!/[()]/.test(character)) statement.hasCode = true;
      position += name?.length ?? 1;
    }
  }
  endStatement();
  return comments.sort((a, b) => a.line - b.line);
}
