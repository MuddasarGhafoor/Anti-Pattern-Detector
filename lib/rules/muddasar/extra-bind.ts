import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain, unwrap, usesThis } from "@/lib/detector/ast";
import { removeNode, source } from "@/lib/detector/edits";
import type { Fix, Rule, RuleHit } from "@/lib/detector/types";

/** Why `.bind()` is pointless here (completes "X ..."), or null when it might matter. */
type Verdict = { reason: string } | null;

/** Why `.bind()` does nothing for this function, or null if it might matter. */
function checkFunction(fn: NodePath): Verdict {
  if (fn.isArrowFunctionExpression()) return { reason: "is an arrow function, and arrow functions ignore `.bind()`" };
  if (fn.isFunction() && !usesThis(fn)) return { reason: "never uses `this`, so `.bind()` does nothing" };
  return null;
}

/** Finds what `.bind()` is called on and decides whether binding it is pointless. */
function checkTarget(target: NodePath): { name: string; verdict: Verdict } | null {
  const node = unwrap(target.node);

  if (t.isFunctionExpression(node) || t.isArrowFunctionExpression(node)) {
    return { name: "This function", verdict: checkFunction(target) };
  }

  if (t.isIdentifier(node)) {
    const binding = target.scope.getBinding(node.name);
    if (!binding || binding.constantViolations.length > 0) return null;
    const declared = binding.path;
    if (declared.isFunctionDeclaration()) return { name: `\`${node.name}\``, verdict: checkFunction(declared) };
    if (declared.isVariableDeclarator()) {
      const init = declared.get("init");
      if (init.isFunctionExpression() || init.isArrowFunctionExpression()) {
        return { name: `\`${node.name}\``, verdict: checkFunction(init) };
      }
    }
    return null;
  }

  // this.method.bind(this) inside a class: look the method up in the same class.
  const chain = memberChain(node);
  if (chain && chain.length === 2 && chain[0] === "this") {
    const owner = target.findParent((path) => path.isClass()) as NodePath<t.Class> | null;
    if (!owner) return null;
    for (const member of owner.get("body").get("body")) {
      const key = (member.node as { key?: t.Node }).key;
      if (!t.isIdentifier(key, { name: chain[1] }) || (member.node as { computed?: boolean }).computed) continue;
      if (member.isClassMethod({ kind: "method", static: false })) {
        return { name: `\`${chain[1]}()\``, verdict: checkFunction(member) };
      }
      if (member.isClassProperty()) {
        const value = member.get("value");
        if (value.isArrowFunctionExpression()) {
          return { name: `\`${chain[1]}\``, verdict: { reason: "is an arrow function property, so it is already bound and `.bind()` does nothing" } };
        }
      }
    }
  }
  return null;
}

function buildFix(code: string, call: NodePath<t.CallExpression | t.OptionalCallExpression>): Fix {
  const callee = call.node.callee as t.MemberExpression;
  const statement = call.parentPath;

  // `this.save = this.save.bind(this);` does nothing useful: drop the whole line.
  if (statement?.isAssignmentExpression() && statement.parentPath?.isExpressionStatement()) {
    if (source(code, statement.node.left) === source(code, callee.object)) {
      return { label: "Remove the bind", edits: [removeNode(code, statement.parentPath.node)] };
    }
  }
  // Remove from the `.` (or `?.`) before `bind`, keeping any parentheses around the function.
  let dot = code.lastIndexOf(".", callee.property.start!);
  if (code[dot - 1] === "?") dot--;
  return { label: "Remove .bind()", edits: [{ from: dot, to: call.node.end!, insert: "" }] };
}

/**
 * Extra Bind: calling `.bind(ctx)` on a function that doesn't use `this` (or can't be rebound)
 * adds overhead and suggests a dependency that isn't there (ESLint: no-extra-bind).
 */
export const extraBind: Rule = {
  id: "extra-bind",
  detect({ ast, code }) {
    const hits: RuleHit[] = [];

    traverse(ast, {
      "CallExpression|OptionalCallExpression"(path: NodePath<t.CallExpression | t.OptionalCallExpression>) {
        const callee = path.node.callee;
        if (!(t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee))) return;
        if (callee.computed || !t.isIdentifier(callee.property, { name: "bind" })) return;
        // bind(ctx, ...args) also pre-fills arguments, which is a real use.
        if (path.node.arguments.length > 1 || path.node.arguments.some((arg) => t.isSpreadElement(arg))) return;

        const result = checkTarget(path.get("callee").get("object") as NodePath);
        if (!result?.verdict) return;
        hits.push({
          message: `${result.name} ${result.verdict.reason}.`,
          from: callee.property.start!,
          to: path.node.end!,
          fix: buildFix(code, path),
        });
      },
    });
    return hits;
  },
};
