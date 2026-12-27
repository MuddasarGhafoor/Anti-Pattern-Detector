import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isPromise, promiseStatic, reactionCall, type Reaction } from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type ResolveThen = {
  path: NodePath<t.CallExpression>;
  reaction: Reaction;
  /** The value given to Promise.resolve (null when there is none). */
  value: t.Expression | null;
  /** The value is a promise already, so Promise.resolve() around it does nothing. */
  valueIsPromise: boolean;
  /** A name we can't look behind: it's treated as a plain value. */
  assumed: boolean;
};

/**
 * promiseResolveThen (DrAsync): `Promise.resolve(value).then(f)` creates a promise only to run f
 * on a value that is already there.
 */
export const promiseResolveThen: Rule<ResolveThen> = {
  id: "promise-resolve-then",
  detect({ ast }) {
    const hits: RuleHit<ResolveThen>[] = [];

    traverse(ast, {
      CallExpression(path) {
        const reaction = reactionCall(path.node);
        if (reaction?.method !== "then" || reaction.args.length === 0 || !t.isExpression(reaction.args[0])) return;
        const start = promiseStatic(reaction.receiver);
        if (start?.method !== "resolve" || start.call.arguments.length > 1) return;
        const [argument] = start.call.arguments;
        if (argument && !t.isExpression(argument)) return;
        const value = (argument as t.Expression | undefined) ?? null;

        // `Promise.resolve().then(f);` on its own is the usual way to run f a moment later.
        if (!value && path.parentPath.isExpressionStatement()) return;
        const certainty = isPromise(value, path.scope);
        // An unknown call may or may not give a promise: Promise.resolve() is right there.
        if (certainty === "unknown" && !t.isIdentifier(value) && !t.isMemberExpression(value)) return;

        hits.push({
          message:
            certainty === "yes"
              ? "`Promise.resolve()` around something that is already a promise does nothing."
              : "`Promise.resolve(…).then(…)` creates an extra promise to work with a value that is already there.",
          from: reaction.receiver.start!,
          to: (path.node.callee as t.MemberExpression).property.end!,
          target: { path, reaction, value, valueIsPromise: certainty === "yes", assumed: certainty === "unknown" },
        });
      },
    });
    return hits;
  },
};
