// Trim equal lines first. Bound the LCS table for large generated pages.
function diffLines(before, after) {
  const a = before.split("\n"), b = after.split("\n");
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) start++;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const rows = endA - start, cols = endB - start;
  const chunks = [];
  function emit(kind, lines) {
    if (!lines.length) return;
    chunks.push({ kind, text: lines.join("\n") + "\n" });
  }
  const coarse = (rows + 1) * (cols + 1) > 500000 || rows + cols > 5000;
  if (coarse) {
    emit("removed", a.slice(start, endA));
    emit("added", b.slice(start, endB));
  } else {
    const lengths = Array.from({ length: rows + 1 }, () => new Uint16Array(cols + 1));
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = cols - 1; j >= 0; j--) {
        lengths[i][j] = a[start+i] === b[start+j] ? 1 + lengths[i+1][j+1]
          : Math.max(lengths[i+1][j], lengths[i][j+1]);
      }
    }
    let i = 0, j = 0;
    while (i < rows || j < cols) {
      if (i < rows && j < cols && a[start+i] === b[start+j]) {
        emit("same", ["  " + a[start+i]]);
        i++;
        j++;
      } else if (j === cols || (i < rows && lengths[i+1][j] >= lengths[i][j+1])) {
        emit("removed", ["− " + a[start+i++]]);
      } else {
        emit("added", ["+ " + b[start+j++]]);
      }
    }
  }
  return { chunks, start, coarse };
}

export function showDiff(target, before, after) {
  const { chunks, start, coarse } = diffLines(before, after);
  target.replaceChildren();
  target.scrollTop = target.scrollLeft = 0;
  if (!chunks.length) {
    target.textContent = "Identical source";
    return "";
  }
  for (const chunk of chunks) {
    const line = document.createElement("span");
    line.className = chunk.kind;
    line.textContent = chunk.text;
    target.append(line);
  }
  return (coarse ? "Changed block" : "Changes") + " from line " + (start + 1);
}
