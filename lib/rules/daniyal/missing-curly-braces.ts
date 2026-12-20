import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { indentAt, indentUnit } from "@/lib/detector/edits";
import type { Fix, Rule, RuleHit } from "@/lib/detector/types";

/** Wraps a statement in braces, with the body on its own line (as Prettier would print it). */
function wrapFix(code: string, header: t.Node, body: t.Statement): Fix {
  // Last non-space character before the body (the `)` of the condition, or `else` / `do`).
  let before = body.start! - 1;
  while (before > 0 && /\s/.test(code[before])) before--;
  const onOwnLine = code.slice(before + 1, body.start!).includes("\n");
  const indent = indentAt(code, header.start!);

  if (onOwnLine) {
    return {
      label: "Add curly braces",
      edits: [
        { from: before + 1, to: before + 1, insert: " {" },
        { from: body.end!, to: body.end!, insert: `\n${indent}}` },
      ],
    };
  }
  // A one-line body moves onto its own line; a longer one stays put rather than being re-indented.
  if (!code.slice(body.start!, body.end!).includes("\n")) {
    return {
      label: "Add curly braces",
      edits: [
        { from: before + 1, to: body.start!, insert: ` {\n${indent}${indentUnit(code)}` },
        { from: body.end!, to: body.end!, insert: `\n${indent}}` },
      ],
    };
  }
  return {
    label: "Add curly braces",
    edits: [
      { from: body.start!, to: body.start!, insert: "{ " },
      { from: body.end!, to: body.end!, insert: " }" },
    ],
  };
}

/**
 * Missing Curly Braces: `if (ok) doThing();` without braces makes it easy to add a second
 * line that looks guarded but isn't (ESLint: curly).
 */
export const missingCurlyBraces: Rule = {
  id: "missing-curly-braces",
  detect({ ast, code }) {
    const hits: RuleHit[] = [];

    const report = (owner: NodePath, body: t.Statement, label: string) => {
      if (t.isBlockStatement(body) || t.isEmptyStatement(body)) return;
      hits.push({
        message: `The body of this \`${label}\` has no curly braces.`,
        from: body.start!,
        to: body.end!,
        fix: wrapFix(code, owner.node, body),
      });
    };

    traverse(ast, {
      IfStatement(path) {
        report(path, path.node.consequent, "if");
        const alternate = path.node.alternate;
        if (alternate && !t.isIfStatement(alternate)) report(path, alternate, "else");
      },
      "ForStatement|ForInStatement|ForOfStatement"(path: NodePath<t.ForStatement | t.ForInStatement | t.ForOfStatement>) {
        report(path, path.node.body, "for");
      },
      WhileStatement(path) {
        report(path, path.node.body, "while");
      },
      DoWhileStatement(path) {
        report(path, path.node.body, "do...while");
      },
    });
    return hits;
  },
};
