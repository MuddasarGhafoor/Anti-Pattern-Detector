import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain, mentions, unwrap, usesThis } from "@/lib/detector/ast";
import { findExits, promiseConstructor, settleCall, spotFor, type Exit, type PromiseConstructor, type SettleNames, type Spot } from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

/** What a callback does for one outcome: pass it on, give one expression, or run some code. */
export type Outcome =
  | { kind: "pass" }
  | { kind: "value"; exit: Pick<Exit, "kind" | "argument"> }
  | { kind: "code"; statements: t.Statement[]; exits: Exit[] };

export type ManualPromisify = PromiseConstructor & {
  /** The call that takes the callback. */
  call: t.CallExpression;
  callee: t.Expression;
  /** The object a method belongs to (null for a plain function). */
  object: t.Expression | null;
  args: t.CallExpression["arguments"];
  error: t.Identifier;
  result: t.Function["params"][number] | null;
  onError: Outcome;
  onResult: Outcome;
  moved: t.Statement[];
  spot: Spot;
};

// These give more than one result, or util.promisify() returns something else for them.
const special = new Set(["exec", "execFile", "read", "readv", "write", "writev", "lookup", "lookupService", "exists", "question", "setTimeout", "setImmediate", "setInterval"]);

/** Whether the test asks "was there an error?" (or, with `negated`, "was there none?"). */
function errorTest(test: t.Expression, error: string): "error" | "success" | null {
  const value = unwrap(test);
  if (t.isIdentifier(value, { name: error })) return "error";
  if (t.isUnaryExpression(value, { operator: "!" })) {
    const inner = errorTest(value.argument, error);
    return inner === "error" ? "success" : inner === "success" ? "error" : null;
  }
  if (t.isBinaryExpression(value) && t.isIdentifier(value.left, { name: error }) && (t.isNullLiteral(value.right) || t.isIdentifier(value.right, { name: "undefined" }))) {
    if (/^!==?$/.test(value.operator)) return "error";
    if (/^===?$/.test(value.operator)) return "success";
  }
  return null;
}

function readOutcome(statements: t.Statement[], names: SettleNames, passes: (exit: Pick<Exit, "kind" | "argument">) => boolean): Outcome | null {
  const exits = findExits(statements, names);
  if (!exits) return null;
  const flat = statements.length === 1 && t.isBlockStatement(statements[0]) ? statements[0].body : statements;
  const isBareReturn = flat.length === 2 && t.isReturnStatement(flat[1]) && !flat[1].argument;
  if (exits.length === 1 && (flat.length === 1 || isBareReturn) && !t.isIfStatement(flat[0]) && !t.isTryStatement(flat[0])) {
    return passes(exits[0]) ? { kind: "pass" } : { kind: "value", exit: exits[0] };
  }
  return { kind: "code", statements: flat, exits };
}

/** Splits an error-first callback in what it does with an error and with a result. */
function readCallback(callback: t.ArrowFunctionExpression | t.FunctionExpression, names: SettleNames) {
  const [error, result = null] = callback.params;
  if (!t.isIdentifier(error) || callback.params.length > 2 || t.isRestElement(result) || callback.async || callback.generator) return null;
  const passesError = (exit: Pick<Exit, "kind" | "argument">) => exit.kind === "reject" && t.isIdentifier(exit.argument, { name: error.name });
  const passesResult = (exit: Pick<Exit, "kind" | "argument">) =>
    exit.kind === "resolve" && (result === null ? exit.argument === null : t.isIdentifier(result) && t.isIdentifier(exit.argument, { name: result.name }));

  const [first] = t.isBlockStatement(callback.body) ? callback.body.body : [];
  const onlyExpression = !t.isBlockStatement(callback.body) ? callback.body : callback.body.body.length === 1 && t.isExpressionStatement(first) ? first.expression : null;
  let onError: Outcome | null = null;
  let onResult: Outcome | null = null;
  let resultCode: t.Node[] = [];

  if (onlyExpression) {
    // err ? reject(err) : resolve(data)
    const choice = unwrap(onlyExpression);
    if (!t.isConditionalExpression(choice)) return null;
    const test = errorTest(choice.test, error.name);
    const sides = test === "error" ? [choice.consequent, choice.alternate] : test === "success" ? [choice.alternate, choice.consequent] : null;
    if (!sides) return null;
    const [failed, worked] = sides.map((side) => settleCall(side, names));
    if (!failed || !worked) return null;
    onError = passesError(failed) ? { kind: "pass" } : { kind: "value", exit: failed };
    onResult = passesResult(worked) ? { kind: "pass" } : { kind: "value", exit: worked };
    resultCode = [sides[1]];
  } else if (t.isIfStatement(first)) {
    const rest = (callback.body as t.BlockStatement).body.slice(1);
    const test = errorTest(first.test, error.name);
    if (!test || (first.alternate && rest.length > 0)) return null;
    if (!first.alternate && test === "success") return null;
    const other = first.alternate ? [first.alternate] : rest;
    const [failed, worked] = test === "error" ? [[first.consequent], other] : [other, [first.consequent]];
    onError = readOutcome(failed, names, passesError);
    onResult = readOutcome(worked, names, passesResult);
    resultCode = worked;
  }
  // The result handler can't see the error any more.
  if (!onError || !onResult || resultCode.some((node) => mentions(node, new Set([error.name])))) return null;
  return { error, result, onError, onResult };
}

/**
 * customPromisification (DrAsync): a `new Promise` around a function with an error-first
 * callback. Node.js has util.promisify() for exactly that.
 */
export const customPromisification: Rule<ManualPromisify> = {
  id: "custom-promisification",
  detect({ ast, code, isReact }) {
    const hits: RuleHit<ManualPromisify>[] = [];
    // util.promisify() is part of Node.js, not of the browser.
    if (isReact || /\b(window|document)\./.test(code)) return hits;

    traverse(ast, {
      NewExpression(path: NodePath<t.NewExpression>) {
        const found = promiseConstructor(path);
        if (!found || found.uses.resolve === 0 || found.uses.reject === 0 || found.executor.node.async) return;
        if (found.executor.isFunctionExpression() && usesThis(found.executor as NodePath<t.Function>)) return;
        const { body } = found.executor.node;
        const statements = t.isBlockStatement(body) ? body.body : [];
        const last = statements.at(-1);
        const call = unwrap(t.isBlockStatement(body) ? (t.isExpressionStatement(last) ? last.expression : t.isReturnStatement(last) && last.argument ? last.argument : body) : body);
        if (!t.isCallExpression(call) || !t.isExpression(call.callee)) return;

        const chain = memberChain(call.callee);
        const callback = call.arguments.at(-1);
        if (!chain || special.has(chain.at(-1)!) || (!t.isArrowFunctionExpression(callback) && !t.isFunctionExpression(callback))) return;
        const args = call.arguments.slice(0, -1);
        const moved = statements.slice(0, -1);
        if ([...args, ...moved, call.callee].some((node) => mentions(node, found.names))) return;
        const read = readCallback(callback, found.names);
        const spot = spotFor(path, moved);
        if (!read || !spot) return;
        const exits = [read.onError, read.onResult].reduce((sum, item) => sum + (item.kind === "code" ? item.exits.length : 1), 0);
        if (exits !== found.uses.resolve + found.uses.reject) return;

        hits.push({
          message: `This wraps \`${chain.join(".")}\` in a promise by hand: extra lines that have to be repeated, and got right, for every callback function.`,
          from: path.node.start!,
          to: found.executor.node.params.at(-1)!.end!,
          target: { ...found, call, callee: call.callee, object: t.isMemberExpression(call.callee) ? (call.callee.object as t.Expression) : null, args, ...read, moved, spot },
        });
      },
    });
    return hits;
  },
};
