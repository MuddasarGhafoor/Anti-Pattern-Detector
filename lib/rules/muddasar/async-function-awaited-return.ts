import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { insideTry } from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type AwaitedReturn = { expression: t.AwaitExpression };

/**
 * asyncFunctionAwaitedReturn (DrAsync): `return await x` in an async function. The function's own
 * promise already waits for x, so the extra await only adds a step. Inside try it's needed: the
 * await is what lets the catch see the error.
 */
export const asyncFunctionAwaitedReturn: Rule<AwaitedReturn> = {
  id: "async-function-awaited-return",
  detect({ ast }) {
    const hits: RuleHit<AwaitedReturn>[] = [];
    const report = (expression: t.AwaitExpression, from: number) =>
      hits.push({
        message: "`return await` waits for the promise twice. Return the promise itself: the caller waits for it anyway.",
        from,
        to: expression.end!,
        target: { expression },
      });

    traverse(ast, {
      ReturnStatement(path) {
        const { argument } = path.node;
        const fn = path.getFunctionParent();
        if (!t.isAwaitExpression(argument) || !fn?.node.async || fn.node.generator || insideTry(path)) return;
        report(argument, path.node.start!);
      },
      ArrowFunctionExpression({ node }) {
        if (node.async && t.isAwaitExpression(node.body)) report(node.body, node.body.start!);
      },
    });
    return hits;
  },
};
