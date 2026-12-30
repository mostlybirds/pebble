// Splits a shell command into words
export function parse(source, isPowerShell) {
  const escapeMark = isPowerShell ? "`" : "\\";
  const kept = [];
  const keep = (value, isInput) => {
    kept.push({ value, isInput });
    return String.fromCharCode(0xe000 + kept.length - 1);
  };
  const text = source
    .replace(/\r\n/g, "\n")
    .replace(
      /\$\(\s*cat\s+<<-?\s*(['"]?)(\w+)\1\n([\s\S]*?)\n?[ \t]*\b\2\s*\)/g,
      (_, _quote, _end, value) => keep(value),
    )
    .replace(/@(['"])\n([\s\S]*?)\n\1@/g, (_, _quote, value) => keep(value))
    .replace(
      /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n([\s\S]*?)(?:^|\n)[ \t]*\2(?=\s|$)/g,
      (_, _quote, _end, rest, value) => ` ${keep(value, true)} ${rest}`,
    );
  const commands = [];

  function read(text) {
    let words = [];
    let input;
    let word;
    let isTarget = false;

    function add(more, isUnknown = false) {
      word ??= { text: "", isUnknown: false };
      word.text += more;
      word.isUnknown ||= isUnknown;
    }
    function endWord() {
      if (!word) return;
      const only = kept[word.text.charCodeAt(0) - 0xe000];
      if (only?.isInput) input = only.value;
      else if (!isTarget) {
        word.text = word.text.replace(
          /[\ue000-\uf8ff]/g,
          (mark) => kept[mark.charCodeAt(0) - 0xe000]?.value ?? mark,
        );
        words.push(word);
      }
      if (!only?.isInput) isTarget = false;
      word = undefined;
    }
    function endCommand() {
      endWord();
      if (words.length) commands.push({ words, input });
      words = [];
      input = undefined;
    }
    // Reads $(…) or backticks
    function substitute(start, close) {
      let depth = 1;
      let end = start;
      for (; end < text.length; end += 1) {
        if (close === ")" && text[end] === "(") depth += 1;
        if (text[end] === close) depth -= 1;
        if (!depth) break;
      }
      read(text.slice(start, end));
      add("", true);
      return end;
    }
    function expand(at) {
      if (text[at] === "$" && text[at + 1] === "(") {
        return substitute(at + 2, ")");
      }
      if (text[at] === "`") return substitute(at + 1, "`");
      add(text[at], true);
      return at;
    }

    for (let at = 0; at < text.length; at += 1) {
      const char = text[at];
      if (char === escapeMark) {
        at += 1;
        if (text[at] !== "\n") add(text[at] ?? "");
      } else if (char === "'") {
        const end = text.indexOf("'", at + 1);
        add(text.slice(at + 1, end < 0 ? undefined : end));
        at = end < 0 ? text.length : end;
      } else if (char === '"') {
        add("");
        for (at += 1; at < text.length && text[at] !== '"'; at += 1) {
          if (text[at] === escapeMark) {
            at += 1;
            if (!/["$`\\\n]/.test(text[at])) add(escapeMark);
            if (text[at] !== "\n") add(text[at] ?? "");
          } else if (/[$`]/.test(text[at])) at = expand(at);
          else add(text[at]);
        }
      } else if (/[$`]/.test(char)) at = expand(at);
      else if (char === "#" && !word) {
        const end = text.indexOf("\n", at);
        at = (end < 0 ? text.length : end) - 1;
      } else if (/[<>]/.test(char) || (char === "&" && text[at + 1] === ">")) {
        if (/^\d+$/.test(word?.text)) word = undefined;
        endWord();
        const [sign] = /^[<>&|]+(?:(?<=&)[\d-]+)?/.exec(text.slice(at));
        isTarget = !/&[\d-]+$/.test(sign);
        at += sign.length - 1;
      } else if (/[\n;&|()]/.test(char)) endCommand();
      else if (/\s/.test(char)) endWord();
      else add(char);
    }
    endCommand();
  }

  read(text);
  return commands;
}

// Sorts words into flags and the rest
export function readFlags(words, valued) {
  const flags = {};
  const rest = [];
  const set = (name, value) => {
    flags[name] ??= [];
    flags[name].push(value);
  };
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at];
    const { text, isUnknown } = word;
    if (text === "--") {
      rest.push(...words.slice(at + 1));
      break;
    }
    if (text.startsWith("--")) {
      const [, name, value] = /^--([^=]*)(?:=([\s\S]*))?$/.exec(text);
      if (value !== undefined) set(name, { text: value, isUnknown });
      else if (valued.includes(name)) set(name, words[++at]);
      else set(name, { text: "" });
    } else if (/^-./.test(text)) {
      for (let letter = 1; letter < text.length; letter += 1) {
        const name = text[letter];
        if (!valued.includes(name)) {
          set(name, { text: "" });
          continue;
        }
        const value = text.slice(letter + 1).replace(/^=/, "");
        set(name, value ? { text: value, isUnknown } : words[++at]);
        break;
      }
    } else rest.push(word);
  }
  const get = (...names) =>
    names.flatMap((name) => flags[name] ?? []).find(Boolean);
  return { get, rest };
}
