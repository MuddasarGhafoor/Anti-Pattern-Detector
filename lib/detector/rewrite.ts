import * as t from "@babel/types";
import { indentAt, indentUnit, outerRange, reindent, sliceWithEdits } from "@/lib/detector/edits";
import type { Spot } from "@/lib/detector/promises";
import type { TextEdit } from "@/lib/detector/types";

/** The text of some statements, moved to another indentation. */
export function movedStatements(code: string, statements: t.Statement[], indent: string, edits: TextEdit[] = []) {
  if (statements.length === 0) return "";
  const from = statements[0].start!;
  const to = statements.at(-1)!.end!;
  const inside = edits.filter((edit) => edit.from >= from && edit.to <= to);
  return reindent(sliceWithEdits(code, from, to, inside), indentAt(code, from), indent);
}

/**
 * Replaces `new Promise(…)` with an expression, and puts the statements that were inside its
 * executor where `spot` says.
 */
export function replaceConstructor(code: string, node: t.NewExpression, spot: Spot, moved: t.Statement[], expression: string): TextEdit[] {
  if (spot.kind === "replace") return [{ from: node.start!, to: node.end!, insert: expression }];
  if (spot.kind === "before") {
    const indent = indentAt(code, spot.statement.start!);
    return [
      { from: spot.statement.start!, to: spot.statement.start!, insert: `${movedStatements(code, moved, indent)}\n${indent}` },
      { from: node.start!, to: node.end!, insert: expression },
    ];
  }
  const body = outerRange(code, spot.arrow.body);
  return [{ ...body, insert: blockBody(code, spot.arrow, moved, `return ${expression};`) }];
}

/** A `{ … }` body for an arrow function, from statements and a last line. */
export function blockBody(code: string, fn: t.Node, statements: t.Statement[], last: string | null, edits: TextEdit[] = []) {
  const indent = indentAt(code, fn.start!);
  const inner = indent + indentUnit(code);
  const lines = [movedStatements(code, statements, inner, edits), last].filter(Boolean);
  return `{\n${lines.map((line) => inner + line).join("\n")}\n${indent}}`;
}
