import * as t from "@babel/types";
import { indentAt, reindent, sliceWithEdits, source } from "@/lib/detector/edits";
import { exitEdits, insideTry, type Exit } from "@/lib/detector/promises";
import { blockBody, movedStatements, replaceConstructor } from "@/lib/detector/rewrite";
import type { Fixer } from "@/lib/detector/types";
import type { OneArgExecutor } from "@/lib/rules/muddasar/executor-one-arg-used";

const settled = (code: string, exit: Pick<Exit, "kind" | "argument">) =>
  `Promise.${exit.kind}(${exit.argument ? source(code, exit.argument) : ""})`;

/** Uses Promise.resolve/reject, the promise that settles it, or an async function instead of the constructor. */
export const fixExecutorOneArgUsed: Fixer<OneArgExecutor> = (target, { code }) => {
  const { path, executor } = target;
  const node = path.node;
  const caution =
    target.shape !== "async" && insideTry(path) ? "The code now runs directly in the try block, so its catch also sees errors from it." : undefined;

  switch (target.shape) {
    case "value":
      return {
        label: `Use Promise.${target.kind}`,
        edits: replaceConstructor(code, node, target.spot, target.moved, settled(code, target)),
        caution,
      };

    case "chain": {
      const text = reindent(target.chain.text, indentAt(code, target.chainNode.start!), indentAt(code, node.start!));
      return { label: "Return the existing promise", edits: replaceConstructor(code, node, target.spot, target.moved, text), caution };
    }

    case "paths": {
      const body = (executor.node.body as t.BlockStatement).body;
      const edits = exitEdits(code, target.exits, (text, exit) => `return ${settled(text, exit)};`);
      const { holder } = target;
      if (t.isReturnStatement(holder)) {
        const text = movedStatements(code, body, indentAt(code, holder.start!), edits);
        return { label: `Use Promise.${target.used}`, edits: [{ from: holder.start!, to: holder.end!, insert: text }], caution };
      }
      return {
        label: `Use Promise.${target.used}`,
        edits: [{ from: node.start!, to: node.end!, insert: blockBody(code, holder, body, null, edits) }],
        caution,
      };
    }

    case "async": {
      // The async function already gives a promise: return from it instead of calling resolve.
      const body = executor.node.body as t.BlockStatement;
      const text = sliceWithEdits(code, body.start!, body.end!, exitEdits(code, target.exits));
      const moved = reindent(text, indentAt(code, body.end! - 1), indentAt(code, node.start!));
      return { label: "Use the async function's own promise", edits: [{ from: node.start!, to: node.end!, insert: `(async () => ${moved})()` }] };
    }
  }
};
