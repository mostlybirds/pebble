const heredocStart = /<<-?[ \t]*(?:(["'])([^\n]+?)\1|\\?([A-Za-z_][\w-]*))/y;
const expansion = /\$\{[^}\n]*\}/y;
const escapedString = /\$'(?:\\[\s\S]|[^\\'])*'/y;

export function findShellComments(source) {
  const comments = [];
  const heredocs = [];
  let position = 0;

  function match(pattern) {
    pattern.lastIndex = position;
    return pattern.exec(source);
  }

  function skipHeredocs() {
    for (const name of heredocs.splice(0)) {
      const end = new RegExp(`^[ \\t]*${RegExp.escape(name)}[ \\t]*$`, "gm");
      end.lastIndex = position;
      const found = end.exec(source);
      if (found) position = found.index + found[0].length;
    }
  }

  function readDoubleQuotes() {
    position += 1;
    while (position < source.length && source[position] !== '"') {
      if (source.startsWith("$(", position)) {
        position += 2;
        readCode(true);
      } else {
        position += source[position] === "\\" ? 2 : 1;
      }
    }
    position += 1;
  }

  // Script or quoted command
  function readCode(isQuoted) {
    let depth = 0;
    while (position < source.length) {
      const character = source[position];
      const skipped = match(expansion) ?? match(escapedString);
      const heredoc = match(heredocStart);
      if (skipped) {
        position += skipped[0].length;
      } else if (character === '"') {
        readDoubleQuotes();
      } else if (character === "'") {
        const end = source.indexOf("'", position + 1);
        position = end === -1 ? source.length : end + 1;
      } else if (character === "\n") {
        position += 1;
        skipHeredocs();
      } else if (
        character === "#" &&
        /[\s;&|()]/.test(source[position - 1] ?? " ")
      ) {
        const end = source.indexOf("\n", position);
        const to = end === -1 ? source.length : end;
        const isFirstLine = !source.slice(0, position).trim();
        if (!isFirstLine || source[position + 1] !== "!") {
          comments.push({ from: position, to });
        }
        position = to;
      } else if (source.startsWith("<<<", position)) {
        position += 3;
      } else if (heredoc) {
        heredocs.push(heredoc[2] ?? heredoc[3]);
        position += heredoc[0].length;
      } else {
        position += character === "\\" ? 2 : 1;
        if (character === "(") depth += 1;
        if (character === ")") {
          if (isQuoted && depth === 0) return;
          depth -= 1;
        }
      }
    }
  }

  readCode(false);
  return comments;
}
