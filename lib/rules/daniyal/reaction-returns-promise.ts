import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { insideTry, promiseStatic, reactionCall, returnedValues } from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type WrappedResult = {
  method: "resolve" | "reject";
  argument: t.Expression | null;
  /** What to replace: the call, the whole `return` statement, or the arrow function's body. */
  node: t.Node;
  place: "value" | "statement" | "body";
};

/**
 * reactionReturnsPromise (DrAsync): a .then() or .catch() callback that returns
 * Promise.resolve(x) or Promise.reject(e). A callback's result is wrapped in a promise anyway.
 */
export const reactionReturnsPromise: Rule<WrappedResult> = {
  id: "reaction-returns-promise",
  detect({ ast }) {
    const hits: RuleHit<WrappedResult>[] = [];

    const inspect = (value: t.Expression, place: WrappedResult["place"], holder: t.Node, inTry: boolean) => {
      if (t.isConditionalExpression(value)) {
        inspect(value.consequent, "value", value.consequent, inTry);
        inspect(value.alternate, "value", value.alternate, inTry);
        return;
      }
      const found = promiseStatic(value);
      if (!found || (found.method !== "resolve" && found.method !== "reject") || found.call.arguments.length > 1) return;
      const [argument] = found.call.arguments;
      if (argument && !t.isExpression(argument)) return;
      // `throw` is a statement, and in a try block its own catch would see it.
      if (found.method === "reject" && (place === "value" || inTry)) return;
      const isResolve = found.method === "resolve";
      hits.push({
        message: isResolve
          ? "A `.then()` or `.catch()` callback already turns its result into a promise, so `Promise.resolve()` adds a second one."
          : "A `.then()` or `.catch()` callback already gives a promise, so `Promise.reject()` creates one more just to pass on the error.",
        from: found.call.start!,
        to: found.call.end!,
        target: { method: isResolve ? "resolve" : "reject", argument: (argument as t.Expression | undefined) ?? null, node: isResolve && argument ? found.call : holder, place },
      });
    };

    traverse(ast, {
      CallExpression(path) {
        const reaction = reactionCall(path.node);
        if (!reaction || reaction.method === "finally") return;
        for (const callback of path.get("arguments") as NodePath[]) {
          if (!callback.isArrowFunctionExpression() && !callback.isFunctionExpression()) continue;
          if (callback.node.generator) continue;
          for (const { argument, path: statement } of returnedValues(callback as NodePath<t.Function>)) {
            if (!argument) continue;
            if (statement) inspect(argument, "statement", statement.node, insideTry(statement));
            else inspect(argument, "body", argument, false);
          }
        }
      },
    });
    return hits;
  },
};
