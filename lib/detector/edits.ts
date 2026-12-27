import type { Node } from "@babel/types";
import type { TextEdit } from "@/lib/detector/types";

/** Applies edits that don't overlap. Order doesn't matter. */
export function applyEdits(code: string, edits: TextEdit[]): string {
  const sorted = [...edits].sort((a, b) => b.from - a.from || b.to - a.to);
  let result = code;
  for (const edit of sorted) {
    result = result.slice(0, edit.from) + edit.insert + result.slice(edit.to);
  }
  return result;
}

/** True when two edits touch the same text (two inserts at one spot count as overlapping). */
export function editsOverlap(a: TextEdit, b: TextEdit) {
  if (a.from === b.from) return true;
  if (Math.max(a.from, b.from) < Math.min(a.to, b.to)) return true;
  // An insert strictly inside the other edit's range.
  if (a.from === a.to) return b.from < a.from && a.from < b.to;
  if (b.from === b.to) return a.from < b.from && b.from < a.to;
  return false;
}

function lineStartOf(code: string, offset: number) {
  return code.lastIndexOf("\n", offset - 1) + 1;
}

function lineEndOf(code: string, offset: number) {
  const end = code.indexOf("\n", offset);
  return end === -1 ? code.length : end;
}

/** The whitespace at the start of the line that contains `offset`. */
export function indentAt(code: string, offset: number) {
  const start = lineStartOf(code, offset);
  return /^[ \t]*/.exec(code.slice(start))![0];
}

/** One indentation step, guessed from the code (two spaces by default). */
export function indentUnit(code: string) {
  if (/^\t/m.test(code)) return "\t";
  const sizes = [...code.matchAll(/^( +)\S/gm)].map((match) => match[1].length);
  const smallest = Math.min(...sizes.filter((size) => size > 0));
  return Number.isFinite(smallest) && smallest <= 8 ? " ".repeat(smallest) : "  ";
}

/**
 * Range that removes `from..to`. When that text is alone on its lines, the whole lines go
 * (including the line break), so no blank line is left behind.
 */
export function removalRange(code: string, from: number, to: number): { from: number; to: number } {
  const lineStart = lineStartOf(code, from);
  const lineEnd = lineEndOf(code, to);
  const before = code.slice(lineStart, from);
  const after = code.slice(to, lineEnd);
  if (/^[ \t]*$/.test(before) && /^[ \t]*$/.test(after)) {
    // The last line has no line break after it: take the one before it instead.
    if (lineEnd === code.length && lineStart > 0) return { from: lineStart - 1, to: lineEnd };
    let end = lineEnd + 1;
    // Don't leave a blank line right after `{` or next to another blank line.
    const previousLine = code.slice(code.lastIndexOf("\n", lineStart - 2) + 1, Math.max(lineStart - 1, 0));
    const tidyBefore = lineStart === 0 || /^[ \t]*$/.test(previousLine) || /[{(\[][ \t]*$/.test(previousLine);
    const nextLineEnd = lineEndOf(code, end);
    const nextBlank = end < code.length && /^[ \t]*$/.test(code.slice(end, nextLineEnd));
    if (tidyBefore && nextBlank) end = Math.min(nextLineEnd + 1, code.length);
    return { from: lineStart, to: end };
  }
  // Keep the line, but don't leave a double space behind.
  if (/[ \t]$/.test(before) && /^[ \t]/.test(after)) return { from, to: to + 1 };
  return { from, to };
}

export function removeNode(code: string, node: Node): TextEdit {
  return { ...removalRange(code, node.start!, node.end!), insert: "" };
}

/** Removes one item from a comma-separated list (object properties, attributes, specifiers). */
export function removeListItem(code: string, items: Node[], index: number): TextEdit {
  const item = items[index];
  if (items.length === 1) return { from: item.start!, to: item.end!, insert: "" };
  if (index < items.length - 1) {
    // Remove up to the start of the next item.
    return { from: item.start!, to: items[index + 1].start!, insert: "" };
  }
  // Last item: remove from the end of the previous one.
  return { from: items[index - 1].end!, to: item.end!, insert: "" };
}

/** Re-indents a block of text: lines starting with `from` start with `to` instead. */
export function reindent(text: string, from: string, to: string) {
  return text
    .split("\n")
    .map((line, index) => {
      if (index === 0) return line;
      if (line.startsWith(from)) return to + line.slice(from.length);
      return line.trim() === "" ? "" : line;
    })
    .join("\n");
}

export function source(code: string, node: Node) {
  return code.slice(node.start!, node.end!);
}

/** The text of `from..to` after edits inside that range. */
export function sliceWithEdits(code: string, from: number, to: number, edits: TextEdit[]) {
  return applyEdits(
    code.slice(from, to),
    edits.map((edit) => ({ ...edit, from: edit.from - from, to: edit.to - from })),
  );
}

/** Start and end of an expression including the parentheses around it. */
export function outerRange(code: string, node: Node): { from: number; to: number } {
  if (!node.extra?.parenthesized || typeof node.extra.parenStart !== "number") return { from: node.start!, to: node.end! };
  const close = code.indexOf(")", node.end!);
  return { from: node.extra.parenStart, to: close === -1 ? node.end! : close + 1 };
}

export { lineStartOf, lineEndOf };
