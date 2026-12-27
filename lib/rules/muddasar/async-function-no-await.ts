import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { functionOf, hasOwnAwait } from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type AsyncWithoutAwait = {
  fn: NodePath<t.Function>;
  /** Whether this file calls .then(), .catch() or .finally() on its result, so it must stay a promise. */
  chained: boolean;
};

const isServerAction = (directives: t.Directive[] | undefined) => directives?.some((directive) => directive.value.value === "use server") ?? false;

/** The name other code calls the function by. */
export function functionName(fn: NodePath<t.Function>): string | null {
  const { node, parentPath } = fn;
  if ((t.isObjectMethod(node) || t.isClassMethod(node)) && !node.computed && t.isIdentifier(node.key)) return node.key.name;
  if (t.isFunctionDeclaration(node) && node.id) return node.id.name;
  if (parentPath?.isVariableDeclarator() && t.isIdentifier(parentPath.node.id)) return parentPath.node.id.name;
  if ((parentPath?.isObjectProperty() || parentPath?.isClassProperty()) && !parentPath.node.computed && t.isIdentifier(parentPath.node.key)) {
    return parentPath.node.key.name;
  }
  return null;
}

/** Names of functions whose result gets a .then(), .catch() or .finally() in this file. */
function chainedNames(ast: t.File) {
  const names = new Set<string>();
  t.traverseFast(ast, (node) => {
    if (!t.isMemberExpression(node) || !t.isIdentifier(node.property) || !/^(then|catch|finally)$/.test(node.property.name)) return;
    if (!t.isCallExpression(node.object)) return;
    const callee = node.object.callee;
    if (t.isIdentifier(callee)) names.add(callee.name);
    if (t.isMemberExpression(callee) && t.isIdentifier(callee.property)) names.add(callee.property.name);
  });
  return names;
}

/**
 * asyncFunctionNoAwait (DrAsync): an async function without any `await` of its own. Every call
 * creates a promise that nothing needed.
 */
export const asyncFunctionNoAwait: Rule<AsyncWithoutAwait> = {
  id: "async-function-no-await",
  detect({ ast }) {
    const hits: RuleHit<AsyncWithoutAwait>[] = [];
    // Next.js server actions have to be async, with or without an await.
    if (isServerAction(ast.program.directives)) return hits;
    const chained = chainedNames(ast);

    traverse(ast, {
      Function(fn) {
        const { node } = fn;
        if (!node.async || node.generator || hasOwnAwait(fn)) return;
        if (t.isBlockStatement(node.body) && isServerAction(node.body.directives)) return;
        const name = functionName(fn);
        const label = name ? `\`${name}\`` : "This function";
        const owner = fn.parentPath && functionOf(fn.parentPath)?.node === node ? fn.parentPath.node : node;
        const id = t.isVariableDeclarator(owner) ? owner.id : t.isFunctionDeclaration(node) ? node.id : null;
        hits.push({
          message: `${label} is async but never awaits anything, so every call creates a promise it doesn't need.`,
          from: node.start!,
          to: Math.max(id?.end ?? 0, node.params.at(-1)?.end ?? 0, node.start! + "async".length),
          target: { fn, chained: name !== null && chained.has(name) },
        });
      },
    });
    return hits;
  },
};
