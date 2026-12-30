export function lineFinder(source) {
  const starts = [0];
  for (const { index } of source.matchAll(/\n/g)) starts.push(index + 1);

  return (offset) => {
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (starts[middle] <= offset) low = middle;
      else high = middle - 1;
    }
    return { line: low + 1, start: starts[low] };
  };
}

export function commentAt(source, find, start, end, markerLength) {
  const { line, start: lineStart } = find(start);
  return {
    line,
    endLine: find(end).line,
    before: source.slice(lineStart, start).trim(),
    text: source.slice(start + markerLength, end).trim(),
  };
}

export function lineEnd(source, offset) {
  const end = source.indexOf("\n", offset);
  return end === -1 ? source.length : end;
}
