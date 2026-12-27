import * as t from "@babel/types";
import { outerRange, source } from "@/lib/detector/edits";
import { arrowBody } from "@/lib/detector/promises";
import type { Fixer } from "@/lib/detector/types";
import type { WrappedResult } from "@/lib/rules/daniyal/reaction-returns-promise";

/** Returns the value itself, or throws the error. */
export const fixReactionReturnsPromise: Fixer<WrappedResult> = ({ method, argument, node, place }, { code }) => {
  const text = argument ? source(code, argument) : null;
  if (method === "reject") {
    const statement = `throw ${text ?? "undefined"};`;
    const range = place === "body" ? outerRange(code, node) : { from: node.start!, to: node.end! };
    return { label: "Throw the error", edits: [{ ...range, insert: place === "body" ? `{ ${statement} }` : statement }] };
  }
  const label = "Return the value itself";
  if (text === null) {
    const nothing = place === "statement" ? "return;" : place === "body" ? "{}" : "undefined";
    return { label, edits: [{ from: node.start!, to: node.end!, insert: nothing }] };
  }
  const needsParens = place === "value" && t.isSequenceExpression(argument);
  const insert = place === "body" ? arrowBody(text) : needsParens ? `(${text})` : text;
  return { label, edits: [{ from: node.start!, to: node.end!, insert }] };
};
