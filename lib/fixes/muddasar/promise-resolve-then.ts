import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isSimple, memberChain, uniqueName } from "@/lib/detector/ast";
import { indentAt, sliceWithEdits, source } from "@/lib/detector/edits";
import { isPromise, reactionCall } from "@/lib/detector/promises";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import type { ResolveThen } from "@/lib/rules/muddasar/promise-resolve-then";

/** Whether evaluating the node can throw or run other code. */
function isHarmless(node: t.Node): boolean {
  if (t.isIdentifier(node) || t.isLiteral(node)) return !t.isTemplateLiteral(node) || node.expressions.every((part) => isHarmless(part));
  if (t.isBinaryExpression(node) || t.isLogicalExpression(node)) return isHarmless(node.left) && isHarmless(node.right);
  if (t.isUnaryExpression(node)) return isHarmless(node.argument);
  if (t.isConditionalExpression(node)) return [node.test, node.consequent, node.alternate].every(isHarmless);
  if (t.isArrayExpression(node)) return node.elements.every((element) => element !== null && isHarmless(element));
  if (t.isObjectExpression(node)) return node.properties.every((property) => t.isObjectProperty(property) && !property.computed && isHarmless(property.value));
  return false;
}

/** Whether a later part of the chain handles errors. */
function errorsHandled(path: NodePath<t.CallExpression>) {
  let current: NodePath = path;
  while (current.parentPath?.isMemberExpression() && current.key === "object" && current.parentPath.parentPath?.isCallExpression()) {
    current = current.parentPath.parentPath;
    const link = reactionCall(current.node);
    if (link?.method === "catch" || (link?.method === "then" && link.args.length > 1)) return true;
  }
  return false;
}

/** The expression a callback returns, when that's all it does. */
function onlyValue(fn: t.Node): t.Expression | null {
  if (!t.isArrowFunctionExpression(fn) && !t.isFunctionExpression(fn)) return null;
  if (fn.async || fn.generator) return null;
  if (!t.isBlockStatement(fn.body)) return fn.body;
  const [statement] = fn.body.body;
  return fn.body.body.length === 1 && t.isReturnStatement(statement) ? (statement.argument ?? null) : null;
}

/** The variables an expression reads (not the property names in it). */
function collectNames(node: t.Node, names: Set<string>) {
  if (t.isIdentifier(node)) names.add(node.name);
  else if (t.isMemberExpression(node) && !node.computed) collectNames(node.object, names);
  else if (t.isObjectProperty(node) && !node.computed) collectNames(node.value, names);
  else {
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      for (const item of Array.isArray(child) ? child : [child]) if (item && typeof item === "object" && "type" in item) collectNames(item as t.Node, names);
    }
  }
}

/** The callback's value with its parameter replaced by the argument, or null when that isn't safe. */
function inlined(code: string, path: NodePath, callback: NodePath, value: t.Expression | null): string | null {
  const result = onlyValue(callback.node);
  if (!result || !callback.isFunction()) return null;
  const [param] = callback.node.params;
  if (!param) return value === null || isHarmless(value) ? source(code, result) : null;
  if (!t.isIdentifier(param) || callback.node.params.length > 1) return null;
  const references = callback.scope.getOwnBinding(param.name)?.referencePaths ?? [];
  if (references.length === 0) return value === null || isHarmless(value) ? source(code, result) : null;
  if (!value || (references.length > 1 && !isSimple(value))) return null;

  // A name in the argument could mean something else inside a nested function.
  const names = new Set<string>();
  collectNames(value, names);
  const edits: TextEdit[] = [];
  for (const reference of references) {
    for (const name of names) {
      if (reference.scope.getBinding(name) !== path.scope.getBinding(name)) return null;
    }
    const text = source(code, value);
    const isObject = reference.parentPath?.isMemberExpression() && reference.key === "object";
    const plain = memberChain(value) || t.isCallExpression(value) || (t.isLiteral(value) && !(isObject && t.isNumericLiteral(value)));
    const needsParens = !plain && !reference.parentPath?.isCallExpression();
    const replacement = needsParens ? `(${text})` : text;
    const shorthand = reference.parentPath?.isObjectProperty({ shorthand: true });
    edits.push({ from: reference.node.start!, to: reference.node.end!, insert: shorthand ? `${param.name}: ${replacement}` : replacement });
  }
  return sliceWithEdits(code, result.start!, result.end!, edits);
}

const assumedNote = "Assumes the value isn't a promise itself.";

/**
 * Calls the function directly: `Promise.resolve(x).then(f)` → `Promise.resolve(f(x))`, as the paper
 * suggests. With an error handler later in the chain it uses Promise.try, so that still works.
 */
export const fixPromiseResolveThen: Fixer<ResolveThen> = ({ path, reaction, value, valueIsPromise, assumed }, { code }) => {
  const node = path.node;
  const whole = { from: node.start!, to: node.end! };
  const callback = path.get("arguments.0") as NodePath;
  const callbackText = source(code, callback.node);
  const valueText = value ? source(code, value) : "";

  if (valueIsPromise && value) {
    const receiver = t.isAwaitExpression(value) || t.isConditionalExpression(value) || t.isLogicalExpression(value) ? `(${valueText})` : valueText;
    return { label: "Use the promise itself", edits: [{ from: reaction.receiver.start!, to: reaction.receiver.end!, insert: receiver }] };
  }

  const isFunction = callback.isArrowFunctionExpression() || callback.isFunctionExpression();
  const result = onlyValue(callback.node);
  const caution = assumed ? assumedNote : undefined;

  if (errorsHandled(path) && !(result && isHarmless(result))) {
    const text = value ? `Promise.try(${callbackText}, ${valueText})` : `Promise.try(${callbackText})`;
    return {
      label: "Use Promise.try",
      edits: [{ ...whole, insert: text }],
      caution: `${caution ? `${caution} ` : ""}Promise.try needs a browser from 2025 or later, or Node.js 23.`,
    };
  }

  const label = "Call the function directly";
  if (!isFunction) return { label, edits: [{ ...whole, insert: `Promise.resolve(${callbackText}(${valueText}))` }], caution };
  if ((callback.node as t.Function).async) return { label, edits: [{ ...whole, insert: `(${callbackText})(${valueText})` }], caution };

  const direct = inlined(code, path, callback, value);
  if (direct !== null) {
    const promise = isPromise(result, callback.scope) === "yes";
    return { label, edits: [{ ...whole, insert: promise ? direct : `Promise.resolve(${direct})` }], caution };
  }

  // A longer callback gets a name, in front of the statement.
  const statement = path.getStatementParent();
  if (statement && Array.isArray(statement.container) && statement.getFunctionParent() === path.getFunctionParent()) {
    const name = uniqueName("handleValue", code);
    const indent = indentAt(code, statement.node.start!);
    return {
      label,
      edits: [
        { from: statement.node.start!, to: statement.node.start!, insert: `const ${name} = ${callbackText};\n${indent}` },
        { ...whole, insert: `Promise.resolve(${name}(${valueText}))` },
      ],
      caution,
    };
  }
  return { label, edits: [{ ...whole, insert: `Promise.resolve((${callbackText})(${valueText}))` }], caution };
};
