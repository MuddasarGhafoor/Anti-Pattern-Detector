import * as t from "@babel/types";
import { indentAt, indentUnit, outerRange, source } from "@/lib/detector/edits";
import { insideTry, isPromise, ownNodes, promiseStatic, reachesEnd, returnedValues } from "@/lib/detector/promises";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import type { AsyncWithoutAwait } from "@/lib/rules/muddasar/async-function-no-await";

/** The `async` keyword and the space after it. */
export function asyncKeyword(code: string, fn: t.Function): TextEdit {
  const match = /\basync\b[ \t]*/g;
  match.lastIndex = fn.start!;
  const found = match.exec(code)!;
  return { from: found.index, to: found.index + found[0].length, insert: "" };
}

/** `Promise<User>` → the `User` part of a return type. */
function promisedType(fn: t.Function) {
  const annotation = t.isTSTypeAnnotation(fn.returnType) ? fn.returnType.typeAnnotation : null;
  if (!t.isTSTypeReference(annotation) || !t.isIdentifier(annotation.typeName, { name: "Promise" })) return null;
  const [inner] = annotation.typeArguments?.params ?? [];
  return inner ? { annotation, inner } : null;
}

/**
 * Removes `async`. When the file chains .then() on the function's result, the function keeps
 * returning a promise: plain values are wrapped in Promise.resolve().
 */
export const fixAsyncFunctionNoAwait: Fixer<AsyncWithoutAwait> = ({ fn, chained }, { code }) => {
  const { node } = fn;
  const edits: TextEdit[] = [asyncKeyword(code, node)];
  const values = returnedValues(fn);
  const block = t.isBlockStatement(node.body) ? node.body : null;
  const canReachEnd = block !== null && reachesEnd(block.body);
  const answers = values.map((value) => isPromise(value.argument, value.scope));

  const throws: t.ThrowStatement[] = [];
  ownNodes(fn, (path) => {
    if (path.isThrowStatement() && !insideTry(path)) throws.push(path.node);
  });

  const alreadyPromise = !canReachEnd && answers.length > 0 && answers.every((answer) => answer === "yes");
  const type = promisedType(node);
  const plainValues = answers.every((answer) => answer === "no");
  const keepPromise = (chained || (type !== null && !plainValues)) && (!alreadyPromise || throws.length > 0);

  if (keepPromise) {
    for (const { argument, path } of values) {
      if (argument && promiseStatic(argument)) continue;
      if (path) {
        const value = argument ? source(code, argument) : "";
        edits.push({ from: path.node.start!, to: path.node.end!, insert: `return Promise.resolve(${value});` });
      } else {
        edits.push({ ...outerRange(code, argument!), insert: `Promise.resolve(${source(code, argument!)})` });
      }
    }
    for (const statement of throws) {
      edits.push({ from: statement.start!, to: statement.end!, insert: `return Promise.reject(${source(code, statement.argument)});` });
    }
    if (block && canReachEnd) {
      const indent = indentAt(code, node.start!);
      const last = block.body.at(-1);
      const line = "return Promise.resolve();";
      edits.push(
        last
          ? { from: last.end!, to: last.end!, insert: `\n${indentAt(code, last.start!)}${line}` }
          : { from: block.start!, to: block.end!, insert: `{\n${indent}${indentUnit(code)}${line}\n${indent}}` },
      );
    }
    return { label: "Remove async, return a promise", edits };
  }

  if (type && plainValues) {
    edits.push({ from: type.annotation.start!, to: type.annotation.end!, insert: source(code, type.inner) });
  }
  return {
    label: "Remove async",
    edits,
    caution: alreadyPromise ? undefined : "The function no longer returns a promise. Code in other files can still await it, but not call .then() on it.",
  };
};
