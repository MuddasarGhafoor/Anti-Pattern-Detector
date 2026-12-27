import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import {
  findExits,
  promiseConstructor,
  settleCall,
  settlingChain,
  spotFor,
  type Exit,
  type PromiseConstructor,
  type SettlingChain,
  type Spot,
} from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type OneArgExecutor = PromiseConstructor & {
  /** The only one of the two the executor uses. */
  used: "resolve" | "reject";
} & (
    | { shape: "value"; argument: t.Expression | null; kind: "resolve" | "reject"; moved: t.Statement[]; spot: Spot }
    /** Every path of the executor settles the promise: it can become the function's own body. */
    | { shape: "paths"; exits: Exit[]; holder: t.ReturnStatement | t.ArrowFunctionExpression }
    | { shape: "async"; exits: Exit[] }
    | { shape: "chain"; chain: SettlingChain; chainNode: t.Node; moved: t.Statement[]; spot: Spot }
  );

/** Names declared anywhere in the executor's own scope that also exist outside it. */
function clashes(found: PromiseConstructor) {
  const own = Object.keys(found.executor.scope.bindings).filter((name) => !found.names.has(name));
  return own.some((name) => found.path.scope.hasBinding(name, { noGlobals: true }));
}

function classify(code: string, found: PromiseConstructor): OneArgExecutor | null {
  const used = found.uses.resolve > 0 ? "resolve" : "reject";
  const total = found.uses.resolve + found.uses.reject;
  const { node } = found.executor;
  const base = { ...found, used } as const;

  if (node.async) {
    const exits = t.isBlockStatement(node.body) ? findExits(node.body.body, found.names) : null;
    return exits && exits.length === total ? { ...base, shape: "async", exits } : null;
  }

  if (!t.isBlockStatement(node.body)) {
    const call = settleCall(node.body, found.names);
    if (call) return { ...base, shape: "value", ...call, moved: [], spot: { kind: "replace" } };
    const chain = settlingChain(code, node.body, found.names);
    return chain && chain.uses === total ? { ...base, shape: "chain", chain, chainNode: node.body, moved: [], spot: { kind: "replace" } } : null;
  }

  const statements = node.body.body;
  const last = statements.at(-1);
  const lastExpression = t.isExpressionStatement(last) ? last.expression : t.isReturnStatement(last) ? last.argument : null;

  const exits = findExits(statements, found.names);
  if (exits && exits.length === total) {
    const moved = statements.slice(0, -1);
    const spot = spotFor(found.path, moved);
    const only = settleCall(lastExpression, found.names);
    if (exits.length === 1 && only && spot) return { ...base, shape: "value", ...only, moved, spot };
    const parent = found.path.parentPath;
    const isBody = parent.isArrowFunctionExpression() && found.path.key === "body";
    if ((isBody || (parent.isReturnStatement() && Array.isArray(parent.container))) && !clashes(found)) {
      return { ...base, shape: "paths", exits, holder: parent.node as t.ReturnStatement | t.ArrowFunctionExpression };
    }
    return null;
  }

  // The promise is settled by the reactions of another promise.
  const chain = lastExpression ? settlingChain(code, lastExpression, found.names) : null;
  if (!chain || chain.uses !== total) return null;
  const moved = statements.slice(0, -1);
  const spot = spotFor(found.path, moved);
  return spot ? { ...base, shape: "chain", chain, chainNode: lastExpression!, moved, spot } : null;
}

/**
 * executorOneArgUsed (DrAsync): `new Promise((resolve, reject) => …)` that only ever resolves, or
 * only ever rejects. Timers and events are left out, like in the paper: they need the constructor.
 */
export const executorOneArgUsed: Rule<OneArgExecutor> = {
  id: "executor-one-arg-used",
  detect({ ast, code }) {
    const hits: RuleHit<OneArgExecutor>[] = [];
    traverse(ast, {
      NewExpression(path: NodePath<t.NewExpression>) {
        const found = promiseConstructor(path);
        if (!found || found.uses.resolve > 0 === found.uses.reject > 0) return;
        const target = classify(code, found);
        if (!target) return;
        const only = target.used === "resolve" ? "resolves" : "rejects";
        hits.push({
          message: `This \`new Promise\` only ever ${only}, so it doesn't need the Promise constructor.`,
          from: path.node.start!,
          to: found.executor.node.params.at(-1)!.end!,
          target,
        });
      },
    });
    return hits;
  },
};
