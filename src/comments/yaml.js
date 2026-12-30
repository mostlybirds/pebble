import { commentAt, lineEnd, lineFinder } from "./lines.js";
import { findShellComments } from "./shell.js";

export function findYamlComments(source) {
  const find = lineFinder(source);
  const comments = [];
  let position = 0;
  let flowDepth = 0;
  let key = { name: "", indent: -1 };

  function isBreak(offset) {
    return !source[offset] || /\s/.test(source[offset]);
  }

  function addComment(start, end) {
    comments.push(commentAt(source, find, start, end, 1));
  }

  function readComment() {
    const end = lineEnd(source, position);
    addComment(position, end);
    position = end;
  }

  function readQuoted(quote) {
    position += 1;
    while (position < source.length && source[position] !== quote) {
      position += source[position] === "\\" && quote === '"' ? 2 : 1;
    }
    position += 1;
  }

  function readPlain() {
    do position += 1;
    while (
      position < source.length &&
      source[position] !== "\n" &&
      !(source[position] === ":" && isBreak(position + 1)) &&
      !(source[position] === "#" && isBreak(position - 1)) &&
      !(flowDepth > 0 && /[,[\]{}]/.test(source[position]))
    );
  }

  // Text after | or >
  function readBlock() {
    while (position < source.length && source[position] !== "\n") {
      if (source[position] === "#" && isBreak(position - 1)) readComment();
      else position += 1;
    }
    position += 1;
    const start = position;
    while (position < source.length) {
      const end = lineEnd(source, position);
      const line = source.slice(position, end);
      if (line.trim() && line.search(/[^ ]/) <= key.indent) break;
      position = end + 1;
    }
    if (key.name !== "run") return;
    const script = source.slice(start, position);
    for (const { from, to } of findShellComments(script)) {
      addComment(start + from, start + to);
    }
  }

  while (position < source.length) {
    const character = source[position];
    const column = position - find(position).start;
    if (/\s/.test(character) || character === ":") {
      position += 1;
    } else if (character === "#" && isBreak(position - 1)) {
      readComment();
    } else if (
      column === 0 &&
      /^(?:---|\.{3})(?!\S)/.test(source.slice(position, position + 4))
    ) {
      key = { name: "", indent: -1 };
      position += 3;
    } else if (/[-?]/.test(character) && isBreak(position + 1)) {
      key = { name: "", indent: column };
      position += 1;
    } else if (/[[{]/.test(character)) {
      flowDepth += 1;
      position += 1;
    } else if (flowDepth > 0 && /[\]},]/.test(character)) {
      if (character !== ",") flowDepth -= 1;
      position += 1;
    } else if (/[&!*]/.test(character)) {
      const end = flowDepth > 0 ? /[\s,\]}]|$/ : /\s|$/;
      position += source.slice(position).search(end);
    } else if (flowDepth === 0 && /[|>]/.test(character)) {
      readBlock();
    } else {
      const start = position;
      if (/["']/.test(character)) readQuoted(character);
      else readPlain();
      const after = source.slice(position, lineEnd(source, position));
      if (flowDepth === 0 && /^[ \t]*:(?!\S)/.test(after)) {
        const name = source.slice(start, position).replace(/^["']|["']$/g, "");
        key = { name: name.trim(), indent: column };
      }
    }
  }
  return comments;
}
