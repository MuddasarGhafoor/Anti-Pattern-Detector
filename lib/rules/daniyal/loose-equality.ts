import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain } from "@/lib/detector/ast";
import { source } from "@/lib/detector/edits";
import type { Fix, Rule, RuleHit } from "@/lib/detector/types";

function isNullish(node: t.Node) {
  return t.isNullLiteral(node) || t.isIdentifier(node, { name: "undefined" });
}

/** Whether `a === null || a === undefined` needs its own parentheses where the comparison was. */
function needsGrouping(path: NodePath) {
  if (path.node.extra?.parenthesized) return false;
  const parent = path.parentPath;
  if (!parent) return false;
  return (
    parent.isLogicalExpression() ||
    parent.isBinaryExpression() ||
    parent.isUnaryExpression() ||
    parent.isAwaitExpression() ||
    parent.isTSAsExpression() ||
    parent.isTSSatisfiesExpression() ||
    (parent.isMemberExpression() && path.key === "object") ||
    (parent.isCallExpression() && path.key === "callee")
  );
}

/**
 * Loose Equality: `==` and `!=` convert types before comparing (`0 == ""` is true), which
 * hides bugs. `===` and `!==` compare without conversion (ESLint: eqeqeq).
 */
export const looseEquality: Rule = {
  id: "loose-equality",
  detect({ ast, code }) {
    const hits: RuleHit[] = [];

    traverse(ast, {
      BinaryExpression(path) {
        const { operator, left, right } = path.node;
        if (operator !== "==" && operator !== "!=") return;
        if (t.isPrivateName(left)) return;
        const strict = operator === "==" ? "===" : "!==";
        const at = code.indexOf(operator, left.end!);

        let fix: Fix = {
          label: `Use ${strict}`,
          edits: [{ from: at, to: at + 2, insert: strict }],
          caution: `${strict} doesn't convert types, so make sure both sides are the same type.`,
        };

        // `x == null` also matches undefined: keep that meaning explicitly.
        const value = isNullish(right) ? left : isNullish(left) ? right : null;
        if (value && memberChain(value)) {
          const name = source(code, value);
          const check =
            operator === "==" ? `${name} === null || ${name} === undefined` : `${name} !== null && ${name} !== undefined`;
          fix = {
            label: "Check null and undefined explicitly",
            edits: [{ from: path.node.start!, to: path.node.end!, insert: needsGrouping(path) ? `(${check})` : check }],
          };
        }

        hits.push({
          message: `\`${operator}\` converts types before comparing. Use \`${strict}\` instead.`,
          from: path.node.start!,
          to: path.node.end!,
          fix,
        });
      },
    });
    return hits;
  },
};
