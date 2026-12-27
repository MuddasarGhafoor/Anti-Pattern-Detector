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
