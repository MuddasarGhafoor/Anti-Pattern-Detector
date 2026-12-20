import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { needsParensAsArrow, usesArgumentsOrNewTarget, usesThis } from "@/lib/detector/ast";
import { removeNode } from "@/lib/detector/edits";
import type { Fix, Rule, RuleHit, TextEdit } from "@/lib/detector/types";

/** Offset of the `)` that closes a function's parameter list. */
function paramsCloseParen(code: string, node: t.Function) {
  const from = node.params.length ? node.params.at(-1)!.end! : code.indexOf("(", node.start!) + 1;
  return code.indexOf(")", from);
}

/** Edits that turn `function (a) { ... }` into `(a) => { ... }`, or null when that's unsafe. */
export function toArrowEdits(code: string, fn: NodePath<t.FunctionExpression>): TextEdit[] | null {
  const node = fn.node;
  if (node.generator || node.typeParameters) return null;
  if (node.id && fn.scope.getBinding(node.id.name)?.referenced) return null;
  if (usesThis(fn) || usesArgumentsOrNewTarget(fn)) return null;

  const start = node.start!;
  const paren = code.indexOf("(", start);
  if (paren === -1 || paren > node.body.start!) return null;
  const header = node.async ? "async " : "";
  const insertAt = node.returnType ? node.returnType.end! : paramsCloseParen(code, node) + 1;

  if (needsParensAsArrow(fn)) {
    return [
      { from: start, to: paren, insert: `(${header}` },
      { from: insertAt, to: insertAt, insert: " =>" },
      { from: node.end!, to: node.end!, insert: ")" },
    ];
  }
  return [
    { from: start, to: paren, insert: header },
    { from: insertAt, to: insertAt, insert: " =>" },
  ];
}

function buildFix(code: string, declarator: NodePath<t.VariableDeclarator>, name: string): Fix | undefined {
  const declaration = declarator.parentPath;
  if (!declaration?.isVariableDeclaration() || declaration.node.declarations.length !== 1) return undefined;
  const binding = declarator.scope.getBinding(name);
  if (!binding || binding.constantViolations.length > 0) return undefined;

  // The function that owns this `this` (arrow functions borrow it from outside).
  const owner = declarator.findParent((path) => path.isFunction() && !path.isArrowFunctionExpression()) ?? declarator.scope.getProgramParent().path;

  const edits: TextEdit[] = [removeNode(code, declaration.node)];
  const converted = new Set<t.Node>();

  for (const reference of binding.referencePaths) {
    if (reference.parentPath?.isObjectProperty({ shorthand: true })) return undefined;
    // Every regular function between the reference and the owner must become an arrow function.
    let current = reference.parentPath;
    while (current && current !== owner) {
      if (current.isFunction() && !current.isArrowFunctionExpression()) {
        if (!current.isFunctionExpression()) return undefined;
        if (!converted.has(current.node)) {
          const arrow = toArrowEdits(code, current);
          if (!arrow) return undefined;
          edits.push(...arrow);
          converted.add(current.node);
        }
      }
      if (current.isClass()) return undefined;
      current = current.parentPath;
    }
    edits.push({ from: reference.node.start!, to: reference.node.end!, insert: "this" });
  }

  return { label: "Use arrow functions", edits };
}

/**
 * This-Assign: `var self = this` so callbacks can reach the outer `this`. Arrow functions
 * (or .bind) do this without an extra alias (Saboury et al., 2017).
 */
export const thisAssign: Rule = {
  id: "this-assign",
  detect({ ast, code }) {
    const hits: RuleHit[] = [];

    traverse(ast, {
      VariableDeclarator(path) {
        const { id, init } = path.node;
        if (!t.isIdentifier(id) || !init || !t.isThisExpression(init)) return;
        hits.push({
          message: `\`this\` is stored in \`${id.name}\`. Use an arrow function so callbacks keep \`this\` instead.`,
          from: path.node.start!,
          to: path.node.end!,
          fix: buildFix(code, path, id.name),
        });
      },
      AssignmentExpression(path) {
        const { left, right, operator } = path.node;
        if (operator !== "=" || !t.isIdentifier(left) || !t.isThisExpression(right)) return;
        hits.push({
          message: `\`this\` is stored in \`${left.name}\`. Use an arrow function so callbacks keep \`this\` instead.`,
          from: path.node.start!,
          to: path.node.end!,
        });
      },
    });
    return hits;
  },
};
