import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { usesThis } from "@/lib/detector/ast";
import { findExits, promiseConstructor, settlingChain, spotFor, type Exit, type PromiseConstructor, type SettlingChain, type Spot } from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type WrappedPromise = PromiseConstructor &
  (
    | { shape: "chain"; chain: SettlingChain; chainNode: t.Node; moved: t.Statement[]; spot: Spot }
    /** `new Promise(async (resolve, reject) => { try { … } catch (error) { reject(error); } })` */
    | { shape: "async"; exits: Exit[] }
  );

/**
 * explicitPromiseConstructor (DrAsync): a `new Promise` around code that already gives a promise,
 * only to pass its result on. An error that isn't passed on by hand gets lost.
 */
export const explicitPromiseConstructor: Rule<WrappedPromise> = {
  id: "explicit-promise-constructor",
  detect({ ast, code }) {
    const hits: RuleHit<WrappedPromise>[] = [];

    function classify(found: PromiseConstructor): WrappedPromise | null {
      const { node } = found.executor;
      const total = found.uses.resolve + found.uses.reject;
      const statements = t.isBlockStatement(node.body) ? node.body.body : [];
      if (found.executor.isFunctionExpression() && usesThis(found.executor as NodePath<t.Function>)) return null;
      if (node.async) {
        const exits = findExits(statements, found.names);
        return exits && exits.length === total ? { ...found, shape: "async", exits } : null;
      }
      const last = statements.at(-1);
      const chainNode = !t.isBlockStatement(node.body) ? node.body : t.isExpressionStatement(last) ? last.expression : t.isReturnStatement(last) ? last.argument : null;
      const chain = chainNode ? settlingChain(code, chainNode, found.names) : null;
      if (!chainNode || !chain || chain.uses !== total) return null;
      const moved = statements.slice(0, -1);
      const spot = spotFor(found.path, moved);
      return spot ? { ...found, shape: "chain", chain, chainNode, moved, spot } : null;
    }

    traverse(ast, {
      NewExpression(path: NodePath<t.NewExpression>) {
        const found = promiseConstructor(path);
        if (!found || found.uses.resolve === 0 || found.uses.reject === 0) return;
        const target = classify(found);
        if (!target) return;
        hits.push({
          message: "This `new Promise` only passes on the result of another promise, so it adds nothing but a place for mistakes.",
          from: path.node.start!,
          to: found.executor.node.params.at(-1)!.end!,
          target,
        });
      },
    });
    return hits;
  },
};
