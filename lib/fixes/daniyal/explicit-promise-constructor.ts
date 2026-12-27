import * as t from "@babel/types";
import { indentAt, reindent, sliceWithEdits } from "@/lib/detector/edits";
import { exitEdits, settleCall } from "@/lib/detector/promises";
import { blockBody, replaceConstructor } from "@/lib/detector/rewrite";
import type { Fixer } from "@/lib/detector/types";
import type { WrappedPromise } from "@/lib/rules/daniyal/explicit-promise-constructor";

/** Returns the promise that was wrapped. */
export const fixExplicitPromiseConstructor: Fixer<WrappedPromise> = (target, { code }) => {
  const { path, executor, names } = target;
  const node = path.node;
  if (target.shape === "chain") {
    const text = reindent(target.chain.text, indentAt(code, target.chainNode.start!), indentAt(code, node.start!));
    return { label: "Return the promise itself", edits: replaceConstructor(code, node, target.spot, target.moved, text) };
  }

  const body = executor.node.body as t.BlockStatement;
  const edits = exitEdits(code, target.exits);
  const [only] = body.body;
  const label = "Use the async function's own promise";
  // A catch that only rejects with the same error isn't needed: an async function does that by itself.
  if (body.body.length === 1 && t.isTryStatement(only) && only.handler && !only.finalizer) {
    const [statement, ...rest] = only.handler.body.body;
    const call = rest.length === 0 && t.isExpressionStatement(statement) ? settleCall(statement.expression, names) : null;
    const { param } = only.handler;
    if (call?.kind === "reject" && t.isIdentifier(param) && t.isIdentifier(call.argument, { name: param.name })) {
      const inside = blockBody(code, node, only.block.body, null, edits);
      return { label, edits: [{ from: node.start!, to: node.end!, insert: `(async () => ${inside})()` }] };
    }
  }
  const text = reindent(sliceWithEdits(code, body.start!, body.end!, edits), indentAt(code, body.end! - 1), indentAt(code, node.start!));
  return { label, edits: [{ from: node.start!, to: node.end!, insert: `(async () => ${text})()` }] };
};
