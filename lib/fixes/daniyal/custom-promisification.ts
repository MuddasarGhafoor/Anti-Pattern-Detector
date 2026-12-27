import * as t from "@babel/types";
import { memberChain } from "@/lib/detector/ast";
import { indentAt, indentUnit, source } from "@/lib/detector/edits";
import { importAccess } from "@/lib/detector/imports";
import { arrowBody, exitEdits } from "@/lib/detector/promises";
import { movedStatements, replaceConstructor } from "@/lib/detector/rewrite";
import type { Fixer } from "@/lib/detector/types";
import type { ManualPromisify, Outcome } from "@/lib/rules/daniyal/custom-promisification";

/** Modules whose functions don't need their object as `this`. */
const plainModules = /^(node:)?(fs|crypto|zlib|dns|child_process|util)$/;

/** A reaction for an outcome that does more than pass the value on. */
function handlerText(code: string, outcome: Outcome, param: string, indent: string): string | null {
  if (outcome.kind === "pass") return null;
  if (outcome.kind === "value") {
    const { kind, argument } = outcome.exit;
    const text = argument ? source(code, argument) : null;
    if (kind === "reject") return `(${param}) => {\n${indent}${indentUnit(code)}throw ${text ?? "undefined"};\n${indent}}`;
    return `(${param}) => ${text === null ? "{}" : arrowBody(text)}`;
  }
  const inner = indent + indentUnit(code);
  return `(${param}) => {\n${inner}${movedStatements(code, outcome.statements, inner, exitEdits(code, outcome.exits))}\n${indent}}`;
}

/** Uses util.promisify() instead of wrapping the callback by hand. */
export const fixCustomPromisification: Fixer<ManualPromisify> = (target, { ast, code }) => {
  const { path, callee, object, args, error, result, onError, onResult, moved, spot } = target;
  const util = importAccess(ast, code, ["node:util", "util"], ["promisify"]);

  // A method needs its object: promisify(db.query).call(db, sql).
  let needsObject = object !== null;
  const root = object ? memberChain(object) : null;
  if (root?.length === 1) {
    const declared = path.scope.getBinding(root[0])?.path;
    const from = declared?.parentPath?.isImportDeclaration() ? declared.parentPath.node.source.value : null;
    const init = declared?.isVariableDeclarator() ? declared.node.init : null;
    const required = t.isCallExpression(init) && t.isIdentifier(init.callee, { name: "require" }) && t.isStringLiteral(init.arguments[0]) ? init.arguments[0].value : null;
    if (plainModules.test(from ?? required ?? "")) needsObject = false;
  }
  const list = args.map((argument) => source(code, argument));
  const promise = `${util.local("promisify")}(${source(code, callee)})`;
  let text = needsObject ? `${promise}.call(${[source(code, object!), ...list].join(", ")})` : `${promise}(${list.join(", ")})`;

  const indent = indentAt(code, spot.kind === "before" ? spot.statement.start! : path.node.start!);
  const worked = handlerText(code, onResult, result ? source(code, result) : "", indent);
  const failed = handlerText(code, onError, error.name, indent);
  if (worked && failed) text += `.then(${worked}, ${failed})`;
  else if (worked) text += `.then(${worked})`;
  else if (failed) text += `.catch(${failed})`;

  return { label: "Use util.promisify", edits: [...util.edits, ...replaceConstructor(code, path.node, spot, moved, text)] };
};
