import type { NodePath, Scope } from "@babel/traverse";
import * as t from "@babel/types";
import { mentions, unwrap, valueKind } from "@/lib/detector/ast";
import { outerRange, sliceWithEdits, source } from "@/lib/detector/edits";

/** `Promise.resolve(x)`, `Promise.reject(x)`…: which one, and the call. */
export function promiseStatic(node: t.Node | null | undefined): { method: string; call: t.CallExpression } | null {
  if (!node) return null;
  const call = unwrap(node);
  if (!t.isCallExpression(call) || !t.isMemberExpression(call.callee) || call.callee.computed) return null;
  if (!t.isIdentifier(call.callee.object, { name: "Promise" }) || !t.isIdentifier(call.callee.property)) return null;
  return { method: call.callee.property.name, call };
}

export type Reaction = {
  method: "then" | "catch" | "finally";
  /** The promise the reaction is added to. */
  receiver: t.Expression;
  args: t.CallExpression["arguments"];
  call: t.CallExpression;
};

/** `promise.then(…)`, `.catch(…)` or `.finally(…)`. */
export function reactionCall(node: t.Node | null | undefined): Reaction | null {
  if (!node) return null;
  const call = unwrap(node);
  if (!t.isCallExpression(call) || !t.isMemberExpression(call.callee) || call.callee.computed) return null;
  const { object, property } = call.callee;
  if (!t.isIdentifier(property) || t.isSuper(object)) return null;
  if (property.name !== "then" && property.name !== "catch" && property.name !== "finally") return null;
  return { method: property.name, receiver: object, args: call.arguments, call };
}

export type Certainty = "yes" | "no" | "unknown";

/** Combines the answers for values that could each be the result. */
function either(answers: Certainty[]): Certainty {
  if (answers.length && answers.every((answer) => answer === "yes")) return "yes";
  if (answers.every((answer) => answer === "no")) return "no";
  return "unknown";
}

/** Whether an expression gives a promise. */
export function isPromise(node: t.Node | null | undefined, scope: Scope, depth = 0): Certainty {
  if (!node) return "no";
  const value = unwrap(node);
  if (depth > 5) return "unknown";
  if (promiseStatic(value) || reactionCall(value)) return "yes";
  if (t.isNewExpression(value)) return t.isIdentifier(value.callee, { name: "Promise" }) ? "yes" : "no";
  if (t.isImportExpression(value)) return "yes";
  if (t.isAwaitExpression(value) || t.isBinaryExpression(value) || valueKind(value) !== null) return "no";
  if (t.isConditionalExpression(value)) return either([value.consequent, value.alternate].map((part) => isPromise(part, scope, depth + 1)));
  if (t.isLogicalExpression(value)) return either([value.left, value.right].map((part) => isPromise(part, scope, depth + 1)));
  if (t.isIdentifier(value)) {
    const binding = scope.getBinding(value.name);
    if (!binding?.constant || !binding.path.isVariableDeclarator() || !t.isIdentifier(binding.path.node.id)) return "unknown";
    return isPromise(binding.path.node.init, binding.scope, depth + 1);
  }
  if (t.isCallExpression(value) && t.isImport(value.callee)) return "yes";
  if (t.isCallExpression(value) && t.isIdentifier(value.callee)) {
    const binding = scope.getBinding(value.callee.name);
    if (!binding) return value.callee.name === "fetch" ? "yes" : "unknown";
    const fn = functionOf(binding.path);
    if (!fn || !binding.constant) return "unknown";
    if (fn.node.async) return fn.node.generator ? "no" : "yes";
    if (fn.node.generator) return "no";
    const returned = returnedValues(fn);
    return returned.length === 0 ? "no" : either(returned.map((item) => isPromise(item.argument, item.scope, depth + 1)));
  }
  return "unknown";
}

/** The function a declaration or variable holds. */
export function functionOf(path: NodePath): NodePath<t.Function> | null {
  if (path.isFunctionDeclaration()) return path;
  if (path.isVariableDeclarator()) {
    const init = path.get("init") as NodePath;
    if (init.isFunctionExpression() || init.isArrowFunctionExpression()) return init as NodePath<t.Function>;
  }
  return null;
}

/** Visits a function's own body, without the functions and classes inside it. */
export function ownNodes(fn: NodePath, visit: (path: NodePath) => void) {
  fn.traverse({
    enter(path) {
      if (path.isFunction() || path.isClass()) {
        path.skip();
        return;
      }
      visit(path);
    },
  });
}

/** Everything a function returns itself: `return` arguments, or an arrow function's expression. */
export function returnedValues(fn: NodePath<t.Function>): { argument: t.Expression | null; path: NodePath | null; scope: Scope }[] {
  const body = fn.node.body;
  if (!t.isBlockStatement(body)) return [{ argument: body as t.Expression, path: null, scope: fn.scope }];
  const found: { argument: t.Expression | null; path: NodePath | null; scope: Scope }[] = [];
  ownNodes(fn, (path) => {
    if (path.isReturnStatement()) found.push({ argument: path.node.argument ?? null, path, scope: path.scope });
  });
  return found;
}

/** Whether a function has an `await` of its own (or `for await`). */
export function hasOwnAwait(fn: NodePath<t.Function>): boolean {
  let found = false;
  ownNodes(fn, (path) => {
    if (path.isAwaitExpression() || (path.isForOfStatement() && path.node.await)) found = true;
    if (path.isVariableDeclaration() && path.node.kind === "await using") found = true;
  });
  return found;
}

/** Whether the path sits in a `try` block with a `catch`, inside the same function. */
export function insideTry(path: NodePath): boolean {
  let current: NodePath = path;
  while (current.parentPath && !current.isFunction()) {
    if (current.parentPath.isTryStatement() && (current.key === "block" || (current.key === "handler" && current.parentPath.node.finalizer))) return true;
    current = current.parentPath;
  }
  return false;
}

/** Whether running can reach the end of these statements. */
export function reachesEnd(statements: t.Statement[]): boolean {
  const last = statements.at(-1);
  if (!last) return true;
  if (t.isReturnStatement(last) || t.isThrowStatement(last)) return false;
  if (t.isBlockStatement(last)) return reachesEnd(last.body);
  if (t.isIfStatement(last)) return !last.alternate || reachesEnd([last.consequent]) || reachesEnd([last.alternate]);
  if (t.isTryStatement(last)) {
    if (last.finalizer && !reachesEnd(last.finalizer.body)) return false;
    return reachesEnd(last.block.body) || (last.handler ? reachesEnd(last.handler.body.body) : false);
  }
  return true;
}

// ───────────── Where a function settles a promise ─────────────

export type Settle = "resolve" | "reject";
/** The names of an executor's parameters, and what calling each one does. */
export type SettleNames = Map<string, Settle>;

/** One place where a function calls resolve or reject as the last thing it does. */
export type Exit = {
  kind: Settle;
  argument: t.Expression | null;
  /** The statement (or expression) to replace. */
  from: number;
  to: number;
};

/** `resolve(x)` or `reject(x)`, when that's all the node is. */
export function settleCall(node: t.Node | null | undefined, names: SettleNames): { kind: Settle; argument: t.Expression | null } | null {
  if (!node) return null;
  const call = unwrap(node);
  if (!t.isCallExpression(call) || !t.isIdentifier(call.callee) || call.arguments.length > 1) return null;
  const kind = names.get(call.callee.name);
  const [argument] = call.arguments;
  if (!kind || (argument && !t.isExpression(argument)) || mentions(argument, names)) return null;
  return { kind, argument: (argument as t.Expression | undefined) ?? null };
}

/**
 * Finds the resolve/reject calls of a list of statements when every path ends in exactly one, so
 * each call can become a `return` or a `throw`. Null when that isn't so.
 */
export function findExits(statements: t.Statement[], names: SettleNames): Exit[] | null {
  const exits: Exit[] = [];
  type Outcome = "ends" | "falls" | "fail";

  function walk(list: t.Statement[], isTail: boolean): Outcome {
    for (let index = 0; index < list.length; index++) {
      const statement = list[index];
      const tail = isTail && index === list.length - 1;

      if (t.isExpressionStatement(statement)) {
        const call = settleCall(statement.expression, names);
        if (call) {
          const next = list[index + 1];
          const thenReturns = t.isReturnStatement(next) && !next.argument;
          if (!tail && !thenReturns) return "fail";
          exits.push({ ...call, from: statement.start!, to: thenReturns ? next.end! : statement.end! });
          return "ends";
        }
      } else if (t.isReturnStatement(statement)) {
        const call = settleCall(statement.argument, names);
        if (!call) return "fail";
        exits.push({ ...call, from: statement.start!, to: statement.end! });
        return "ends";
      } else if (t.isThrowStatement(statement)) {
        return mentions(statement, names) ? "fail" : "ends";
      } else if (t.isBlockStatement(statement)) {
        const outcome = walk(statement.body, tail);
        if (outcome !== "falls") return outcome;
        continue;
      } else if (t.isIfStatement(statement) && !mentions(statement.test, names)) {
        const yes = walk([statement.consequent], tail);
        const no = statement.alternate ? walk([statement.alternate], tail) : "falls";
        if (yes === "fail" || no === "fail") return "fail";
        if (yes === "ends" && no === "ends") return "ends";
        continue;
      } else if (t.isTryStatement(statement) && tail && statement.handler && !mentions(statement.finalizer, names)) {
        const before = exits.length;
        const inside = walk(statement.block.body, true);
        const [only, ...rest] = statement.handler.body.body;
        const passed = rest.length === 0 && t.isExpressionStatement(only) ? settleCall(only.expression, names) : null;
        const param = statement.handler.param;
        const passesOn = passed?.kind === "reject" && t.isIdentifier(param) && t.isIdentifier(passed.argument, { name: param.name });
        // A `throw` in the try block would land in its own catch: only the same when that one just passes it on.
        if (!passesOn && exits.slice(before).some((exit) => exit.kind === "reject")) return "fail";
        const handler = walk(statement.handler.body.body, true);
        return inside === "ends" && handler === "ends" ? "ends" : "fail";
      }
      if (mentions(statement, names) || containsReturn(statement)) return "fail";
    }
    return "falls";
  }

  return walk(statements, true) === "ends" && exits.length > 0 ? exits : null;
}

/** Whether a statement has a `return` of its own (not one inside a nested function). */
export function containsReturn(node: t.Node): boolean {
  if (t.isReturnStatement(node)) return true;
  if (t.isFunction(node) || t.isClass(node)) return false;
  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const child = (node as unknown as Record<string, unknown>)[key];
    for (const item of Array.isArray(child) ? child : [child]) {
      if (item && typeof item === "object" && "type" in item && containsReturn(item as t.Node)) return true;
    }
  }
  return false;
}

/** An expression as an arrow function's body: object literals need parentheses. */
export function arrowBody(text: string) {
  return text.trimStart().startsWith("{") ? `(${text})` : text;
}

const returnText = (code: string, exit: Exit) =>
  exit.kind === "reject"
    ? `throw ${exit.argument ? source(code, exit.argument) : "undefined"};`
    : exit.argument
      ? `return ${source(code, exit.argument)};`
      : "return;";

/** Edits that turn each resolve(x) into `return x;` and each reject(e) into `throw e;`. */
export function exitEdits(code: string, exits: Exit[], text = returnText) {
  return exits.map((exit) => ({ from: exit.from, to: exit.to, insert: text(code, exit) }));
}

/** The parameters of a function as written, in parentheses. */
export function paramsText(code: string, params: t.Function["params"]) {
  return params.length ? `(${code.slice(params[0].start!, params.at(-1)!.end!)})` : "()";
}

/**
 * A callback that settles an outer promise, rewritten as a plain reaction: it returns the value or
 * throws the error. `text` is null when nothing is left to do (`(value) => resolve(value)`).
 */
export type Handler = { text: string | null; kinds: Set<Settle>; uses: number };

/** Rewrites one callback of a promise chain (see Handler). Null when it can't be done. */
export function settleHandler(code: string, node: t.Node | undefined, names: SettleNames, position: Settle): Handler | null {
  if (!node) return null;
  if (t.isIdentifier(node)) {
    const kind = names.get(node.name);
    if (!kind) return null;
    // then(resolve) passes the value on and catch(reject) the error: both happen by themselves.
    const text = kind === position ? null : kind === "resolve" ? "(error) => error" : "(value) => {\n  throw value;\n}";
    return { text, kinds: new Set([kind]), uses: 1 };
  }
  if (!t.isArrowFunctionExpression(node) && !t.isFunctionExpression(node)) return null;
  if (node.generator || node.params.some((param) => mentions(param, names))) return null;

  const [param] = node.params;
  const passesOn = (exit: { kind: Settle; argument: t.Expression | null }) =>
    exit.kind === position && t.isIdentifier(param) && t.isIdentifier(exit.argument, { name: param.name });
  const prefix = node.async ? "async " : "";

  if (!t.isBlockStatement(node.body)) {
    const call = settleCall(node.body, names);
    if (!call) return null;
    const kinds = new Set([call.kind]);
    if (passesOn(call)) return { text: null, kinds, uses: 1 };
    const argument = call.argument ? source(code, call.argument) : null;
    const body = call.kind === "reject" ? `{ throw ${argument ?? "undefined"}; }` : argument === null ? "{}" : arrowBody(argument);
    return { text: `${prefix}${paramsText(code, node.params)} => ${body}`, kinds, uses: 1 };
  }

  const exits = findExits(node.body.body, names);
  if (!exits) return null;
  const kinds = new Set(exits.map((exit) => exit.kind));
  const only = node.body.body.length === 1 && exits.length === 1 ? exits[0] : null;
  if (only && passesOn(only)) return { text: null, kinds, uses: 1 };
  if (only && only.kind === "resolve" && t.isArrowFunctionExpression(node)) {
    const body = only.argument ? arrowBody(source(code, only.argument)) : "{}";
    return { text: `${prefix}${paramsText(code, node.params)} => ${body}`, kinds, uses: 1 };
  }
  return { text: sliceWithEdits(code, node.start!, node.end!, exitEdits(code, exits)), kinds, uses: exits.length };
}

export type SettlingChain = { text: string; uses: number; simplest: boolean };

/**
 * A promise chain whose last reactions settle an outer promise, as text without that outer promise:
 * `load().then((data) => resolve(data)).catch(reject)` → `load()`.
 */
export function settlingChain(code: string, expression: t.Node, names: SettleNames): SettlingChain | null {
  const links: Reaction[] = [];
  let base = unwrap(expression);
  for (let link = reactionCall(base); link; link = reactionCall(base)) {
    links.unshift(link);
    base = link.receiver;
  }
  const first = links.findIndex((link) => link.args.some((argument) => mentions(argument, names)));
  if (first === -1 || mentions(links[first].receiver, names)) return null;

  let text = source(code, links[first].receiver);
  let uses = 0;
  const settling = links.slice(first);
  for (const [index, link] of settling.entries()) {
    // Keeps the line break and indentation before `.then`.
    const member = link.call.callee as t.MemberExpression;
    const join = code.slice(outerRange(code, link.receiver).to, member.property.start!);
    if (!link.args.some((argument) => mentions(argument, names))) {
      if (link.method !== "finally") return null;
      text += `${join}finally(${link.args.map((argument) => source(code, argument)).join(", ")})`;
      continue;
    }
    if (link.method === "finally" || link.args.length > 2) return null;

    const onValue = link.method === "then" ? link.args[0] : undefined;
    const onError = link.method === "then" ? link.args[1] : link.args[0];
    if (onValue && t.isNullLiteral(onValue)) return null;
    const value = onValue ? settleHandler(code, onValue, names, "resolve") : null;
    const error = onError ? settleHandler(code, onError, names, "reject") : null;
    if ((onValue && !value) || (onError && !error)) return null;
    // An error thrown in `then` would now also reach the next `catch`: only fine when that one just passes it on.
    if (value?.kinds.has("reject")) {
      const later = settling.slice(index + 1).filter((next) => next.method !== "finally");
      const passesOn = later.every((next) => {
        const handler = settleHandler(code, next.method === "then" ? next.args[1] : next.args[0], names, "reject");
        return handler !== null && handler.text === null;
      });
      if (!passesOn) return null;
    }
    uses += (value?.uses ?? 0) + (error?.uses ?? 0);

    if (value?.text && error?.text) text += `${join}then(${value.text}, ${error.text})`;
    else if (value?.text) text += `${join}then(${value.text})`;
    else if (error?.text) text += `${join}catch(${error.text})`;
  }
  return { text, uses, simplest: text === source(code, links[first].receiver) };
}

// ───────────── new Promise((resolve, reject) => …) ─────────────

export type PromiseConstructor = {
  path: NodePath<t.NewExpression>;
  executor: NodePath<t.ArrowFunctionExpression | t.FunctionExpression>;
  names: SettleNames;
  /** How often each parameter is used. */
  uses: Record<Settle, number>;
};

/** Reads `new Promise(executor)` when the executor is written in place. */
export function promiseConstructor(path: NodePath<t.NewExpression>): PromiseConstructor | null {
  if (!t.isIdentifier(path.node.callee, { name: "Promise" }) || path.scope.hasBinding("Promise", { noGlobals: true })) return null;
  if (path.node.arguments.length !== 1) return null;
  const executor = path.get("arguments.0") as NodePath;
  if (!executor.isArrowFunctionExpression() && !executor.isFunctionExpression()) return null;
  const { params } = executor.node;
  if (executor.node.generator || params.length === 0 || params.length > 2 || !params.every((param) => t.isIdentifier(param))) return null;

  const names: SettleNames = new Map();
  const uses = { resolve: 0, reject: 0 };
  (["resolve", "reject"] as const).forEach((kind, index) => {
    const param = params[index] as t.Identifier | undefined;
    if (!param) return;
    names.set(param.name, kind);
    uses[kind] = executor.scope.getOwnBinding(param.name)?.referencePaths.length ?? 0;
  });
  return { path, executor: executor as PromiseConstructor["executor"], names, uses };
}

/** Names declared directly in a list of statements. */
function declaredNames(statements: t.Statement[]) {
  return statements.flatMap((statement) =>
    t.isVariableDeclaration(statement) || t.isFunctionDeclaration(statement) || t.isClassDeclaration(statement)
      ? Object.keys(t.getBindingIdentifiers(statement))
      : [],
  );
}

/** Where statements from inside an executor can go once the `new Promise` around them is gone. */
export type Spot =
  | { kind: "replace" }
  /** Before the statement that holds the promise. */
  | { kind: "before"; statement: t.Statement }
  /** `() => new Promise(…)`: the arrow function gets a block body. */
  | { kind: "arrow"; arrow: t.ArrowFunctionExpression };

/** Finds a place for the statements, or null when moving them could change what the code does. */
export function spotFor(path: NodePath<t.NewExpression>, moved: t.Statement[]): Spot | null {
  if (moved.length === 0) return { kind: "replace" };
  if (declaredNames(moved).some((name) => path.scope.hasBinding(name, { noGlobals: true }))) return null;

  const parent = path.parentPath;
  if (parent.isArrowFunctionExpression() && path.key === "body") return { kind: "arrow", arrow: parent.node };
  const holder = parent.isAwaitExpression() ? parent.parentPath : parent;
  const statement = holder.isVariableDeclarator() ? holder.parentPath : holder;
  const runsFirst =
    statement.isReturnStatement() ||
    statement.isExpressionStatement() ||
    (statement.isVariableDeclaration() && statement.node.declarations.length === 1);
  if (!runsFirst || !Array.isArray(statement.container)) return null;
  return { kind: "before", statement: statement.node as t.Statement };
}
