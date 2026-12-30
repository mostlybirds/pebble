import { commentAt, lineEnd, lineFinder } from "./lines.js";

const heredocStart = /<<-?([\p{L}_][\p{L}\p{N}_-]*)[ \t]*\n/uy;

export function findTerraformComments(source) {
  const find = lineFinder(source);
  const comments = [];
  let position = 0;

  // File or interpolation
  function readCode(isInterpolation) {
    let depth = 0;
    while (position < source.length) {
      const character = source[position];
      if (character === "#" || source.startsWith("//", position)) {
        const end = lineEnd(source, position);
        const markerLength = character === "#" ? 1 : 2;
        comments.push(commentAt(source, find, position, end, markerLength));
        position = end;
      } else if (source.startsWith("/*", position)) {
        const close = source.indexOf("*/", position + 2);
        const end = close === -1 ? source.length : close;
        comments.push({
          ...commentAt(source, find, position, end, 2),
          isBlock: true,
        });
        position = end + 2;
      } else if (character === '"') {
        position += 1;
        readString();
      } else if (!skipHeredoc()) {
        position += 1;
        if (character === "{") depth += 1;
        if (character === "}") {
          if (isInterpolation && depth === 0) return;
          depth -= 1;
        }
      }
    }
  }

  function readString() {
    while (position < source.length) {
      const character = source[position];
      if (character === '"') {
        position += 1;
        return;
      }
      if (/^(?:\$\$|%%)\{/.test(source.slice(position, position + 3))) {
        position += 3;
      } else if (/^[$%]\{/.test(source.slice(position, position + 2))) {
        position += 2;
        readCode(true);
      } else {
        position += character === "\\" ? 2 : 1;
      }
    }
  }

  function skipHeredoc() {
    heredocStart.lastIndex = position;
    const start = heredocStart.exec(source);
    if (!start) return false;
    position += start[0].length;
    while (position < source.length) {
      const end = lineEnd(source, position);
      const line = source.slice(position, end);
      position = end + 1;
      if (line.trim() === start[1]) break;
    }
    return true;
  }

  readCode(false);
  return comments;
}
