import type { Node } from "@babel/types";
import type { LineIndex } from "@/lib/detector/lines";
import type { GuideStep } from "@/lib/detector/types";

/** Helpers for writing refactoring guides that use the names and lines of the user's code. */

/** "user-name", "user_name" or "user name" → "userName". */
export function camelName(raw: string, fallback = "value") {
  const words = raw.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (words.length === 0) return fallback;
  const name = words.map((word, index) => (index === 0 ? word[0].toLowerCase() + word.slice(1) : word[0].toUpperCase() + word.slice(1))).join("");
  return /^[A-Za-z_$]/.test(name) ? name : fallback;
}

/** "user-name" → "UserName". */
export function pascalName(raw: string, fallback = "Part") {
  const name = camelName(raw, "");
  return name ? name[0].toUpperCase() + name.slice(1) : fallback;
}

/** "count" → "setCount". */
export function setterName(name: string) {
  return `set${name[0].toUpperCase()}${name.slice(1)}`;
}

/** "line 4" or "lines 4–9". */
export function linesOf(lines: LineIndex, node: Node) {
  const from = node.loc?.start.line ?? lines.lineAt(node.start ?? 0);
  const to = node.loc?.end.line ?? lines.lineAt(Math.max(node.start ?? 0, (node.end ?? 1) - 1));
  return from === to ? `line ${from}` : `lines ${from}–${to}`;
}

/** "a, b and c". */
export function joinList(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** "`a`, `b` and `c`", shortened to "… and 4 more" past `max` names. */
export function codeList(names: string[], max = 6) {
  const quoted = names.slice(0, max).map((name) => `\`${name}\``);
  const rest = names.length - quoted.length;
  if (rest > 0) return `${quoted.join(", ")} and ${rest} more`;
  return joinList(quoted);
}

/** `{ a, b, c }` for a code sketch, wrapped onto more lines when it gets long. */
export function namesObject(names: string[], indent = "  ", width = 64) {
  const single = `{ ${names.join(", ")} }`;
  if (single.length + indent.length <= width) return single;
  const rows: string[] = [];
  let row = "";
  for (const name of names) {
    const next = row ? `${row}, ${name}` : name;
    if (row && next.length + indent.length + 2 > width) {
      rows.push(row);
      row = name;
    } else row = next;
  }
  if (row) rows.push(row);
  return `{\n${rows.map((line) => `${indent}  ${line},`).join("\n")}\n${indent}}`;
}

/** "1 prop" / "3 props". */
export function plural(count: number, word: string, many = `${word}s`) {
  return `${count} ${count === 1 ? word : many}`;
}

/** The offsets of a node, for a step's "Show in code". */
export function at(node: Node | null | undefined): GuideStep["at"] {
  return node && node.start != null && node.end != null ? { from: node.start, to: node.end } : undefined;
}

/** Source text of a node, on one line and cut to `max` characters. */
export function snippet(code: string, node: Node, max = 60) {
  const text = code.slice(node.start!, node.end!).replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
