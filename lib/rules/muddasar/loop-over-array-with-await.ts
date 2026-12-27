import traverse, { type Binding, type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain, unwrap, valueKind } from "@/lib/detector/ast";
import { source } from "@/lib/detector/edits";
import { hasOwnAwait, ownNodes } from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

type Loop = t.ForStatement | t.ForOfStatement | t.ForInStatement;

export type AwaitingLoop = {
  path: NodePath<Loop>;
  /** The array to go through: `files`, or an object whose keys the loop visits. */
  list: { node: t.Expression; kind: "array" | "iterable" | "keys" };
  /** `for (let i = 0; i < files.length; i++)`: the counter and the `files[i]` reads. */
  counter: { binding: Binding; reads: t.MemberExpression[]; others: number } | null;
  /** `results.push(value)` as the last statement: the values can come from Promise.all instead. */
  collect: { array: Binding; value: t.Expression; statement: t.Statement } | null;
  /** `continue` statements of this loop. */
  continues: t.ContinueStatement[];
};

const pauses = /^(sleep|delay|wait|pause|timeout|setTimeout|throttle)/i;
/** Work on one browser page or database transaction has to happen in order. */
const inOrder = /^(page|browser|driver|locator|cy|tx|trx|transaction)$/i;
const mutators = new Set(["push", "unshift", "pop", "shift", "splice", "sort", "reverse", "fill", "copyWithin"]);
const iterableMethods = new Set(["entries", "keys", "values", "matchAll", "querySelectorAll", "getElementsByClassName", "getElementsByTagName", "getElementsByName"]);

/** `for (let i = 0; i < files.length; i++)`: the counter and the array. */
function counterLoop(path: NodePath<t.ForStatement>, code: string) {
  const { init, test, update } = path.node;
  if (!t.isVariableDeclaration(init) || init.declarations.length !== 1) return null;
  const { id, init: start } = init.declarations[0];
  if (!t.isIdentifier(id) || !t.isNumericLiteral(start, { value: 0 })) return null;
  if (!t.isBinaryExpression(test, { operator: "<" }) || !t.isIdentifier(test.left, { name: id.name })) return null;
  if (!t.isMemberExpression(test.right) || test.right.computed || !t.isIdentifier(test.right.property, { name: "length" })) return null;
  const steps =
    (t.isUpdateExpression(update, { operator: "++" }) && t.isIdentifier(update.argument, { name: id.name })) ||
    (t.isAssignmentExpression(update, { operator: "+=" }) &&
      t.isIdentifier(update.left, { name: id.name }) &&
      t.isNumericLiteral(update.right, { value: 1 }));
  const array = test.right.object;
  const binding = path.scope.getBinding(id.name);
  if (!steps || !binding || !memberChain(array) || t.isSuper(array)) return null;

  const body = path.get("body");
  const inBody = binding.referencePaths.filter((reference) => reference.isDescendant(body));
  // The body changes the counter itself.
  if (binding.constantViolations.some((violation) => violation.isDescendant(body) || violation.node === body.node)) return null;
  const reads = inBody
    .map((reference) => reference.parentPath?.node)
    .filter(
      (parent): parent is t.MemberExpression =>
        t.isMemberExpression(parent) && parent.computed && t.isIdentifier(parent.property, { name: id.name }) && source(code, parent.object) === source(code, array),
    );
  return { array, counter: { binding, reads, others: inBody.length - reads.length } };
}

/** What kind of list a for...of goes through (unknown names count as arrays). */
function listKind(path: NodePath, node: t.Expression): "array" | "iterable" {
  let value: t.Node = unwrap(node);
  if (t.isIdentifier(value)) {
    const binding = path.scope.getBinding(value.name);
    if (binding?.path.isVariableDeclarator() && binding.path.node.init) value = unwrap(binding.path.node.init);
  }
  const chain = memberChain(value);
  if (valueKind(value) === "string" || (chain && /^(children|childNodes)$/.test(chain.at(-1)!))) return "iterable";
  if (chain?.at(-1) === "files" && chain.some((part) => /^(target|currentTarget|dataTransfer|input)$/.test(part))) return "iterable";
  if (t.isNewExpression(value) && t.isIdentifier(value.callee) && /^(Set|Map|URLSearchParams|FormData|Headers)$/.test(value.callee.name)) return "iterable";
  if (t.isCallExpression(value) && t.isMemberExpression(value.callee) && t.isIdentifier(value.callee.property)) {
    const owner = value.callee.object;
    // Object.keys() gives an array; map.keys() gives an iterator.
    if (iterableMethods.has(value.callee.property.name) && !t.isIdentifier(owner, { name: "Object" })) return "iterable";
  }
  return "array";
}

function rootName(node: t.Node): string | null {
  let current = unwrap(node);
  while (t.isMemberExpression(current) || t.isOptionalMemberExpression(current)) current = unwrap(current.object);
  return t.isIdentifier(current) ? current.name : null;
}

/** Whether an assignment writes to its own slot of an outer object: `sizes[file] = …`. */
function writesOwnSlot(target: t.Node, path: NodePath, loop: NodePath<Loop>) {
  if (!t.isMemberExpression(target) || !target.computed || !t.isIdentifier(target.object)) return false;
  let usesLoopValue = false;
  t.traverseFast(target.property, (node) => {
    if (t.isIdentifier(node) && path.scope.getBinding(node.name)?.path.findParent((parent) => parent === loop)) usesLoopValue = true;
  });
  return usesLoopValue;
}

/** Reads what an iteration does to the code around the loop. Null when iterations depend on each other. */
function readBody(loop: NodePath<Loop>): Pick<AwaitingLoop, "collect" | "continues"> | null {
  const bodyPath = loop.get("body") as NodePath<t.Statement>;
  const statements = t.isBlockStatement(bodyPath.node) ? bodyPath.node.body : [bodyPath.node];
  const last = statements.at(-1);
  const isOutside = (name: string, path: NodePath) => {
    const binding = path.scope.getBinding(name);
    return !binding || !binding.path.findParent((parent) => parent === loop);
  };

  let independent = true;
  let collect: AwaitingLoop["collect"] = null;
  const continues: t.ContinueStatement[] = [];
  const slots = new Map<Binding, number>();

  const check = (path: NodePath) => {
    const { node } = path;
    if (path.isAssignmentExpression() || path.isUpdateExpression()) {
      const target = path.isAssignmentExpression() ? path.node.left : (node as t.UpdateExpression).argument;
      if (t.isPattern(target)) {
        if (Object.keys(t.getBindingIdentifiers(target)).some((name) => isOutside(name, path))) independent = false;
        return;
      }
      const name = rootName(target);
      if (name !== null && !isOutside(name, path)) return;
      const binding = name === null ? undefined : path.scope.getBinding(name);
      if (binding && path.isAssignmentExpression({ operator: "=" }) && writesOwnSlot(target, path, loop)) slots.set(binding, (slots.get(binding) ?? 0) + 1);
      else independent = false;
    } else if (path.isCallExpression() && t.isMemberExpression(path.node.callee) && t.isIdentifier(path.node.callee.property)) {
      const name = rootName(path.node.callee.object);
      if (!mutators.has(path.node.callee.property.name) || (name !== null && !isOutside(name, path))) return;
      const [value] = path.node.arguments;
      const binding = name === null ? undefined : path.scope.getBinding(name);
      const isLast = path.parentPath?.isExpressionStatement() && path.parentPath.node === last;
      if (
        path.node.callee.property.name === "push" &&
        t.isIdentifier(path.node.callee.object) &&
        binding &&
        isLast &&
        path.node.arguments.length === 1 &&
        t.isExpression(value)
      ) {
        collect = { array: binding, value, statement: last! };
      } else independent = false;
    } else if (path.isAwaitExpression()) {
      const awaited = unwrap(path.node.argument);
      const callee = t.isCallExpression(awaited) ? memberChain(awaited.callee) : null;
      // A pause between requests is there on purpose.
      if (callee && (pauses.test(callee.at(-1)!) || inOrder.test(callee[0]))) independent = false;
    } else if (path.isYieldExpression() || path.isReturnStatement() || (path.isForOfStatement() && path.node.await)) {
      independent = false;
    } else if (path.isBreakStatement() || path.isContinueStatement()) {
      const owner = path.findParent(
        (parent) => parent.isLoop() || (path.isBreakStatement() && parent.isSwitchStatement()),
      );
      if (path.node.label) independent = false;
      else if (owner === loop) {
        if (path.isContinueStatement()) continues.push(path.node);
        else independent = false;
      }
    } else if (path.isVariableDeclaration({ kind: "var" })) {
      // A var lives on after the loop.
      for (const name of Object.keys(t.getBindingIdentifiers(path.node))) {
        if (path.scope.getBinding(name)?.referencePaths.some((reference) => !reference.isDescendant(loop))) independent = false;
      }
    }
  };
  check(bodyPath);
  // Nested functions are included: they can change outer variables too.
  bodyPath.traverse({
    enter(path) {
      if ((path.isReturnStatement() || path.isAwaitExpression() || path.isYieldExpression()) && path.getFunctionParent() !== loop.getFunctionParent()) return;
      check(path);
    },
  });
  if (!independent) return null;

  // The array being filled, or the object with one slot per item, isn't read by other iterations.
  const collected = collect as AwaitingLoop["collect"];
  if (collected) {
    if (continues.length || collected.array.referencePaths.filter((path) => path.isDescendant(loop)).length !== 1) return null;
  }
  for (const [binding, writes] of slots) {
    if (binding.referencePaths.filter((path) => path.isDescendant(bodyPath)).length !== writes) return null;
  }
  return { collect: collected, continues };
}

/**
 * loopOverArrayWithAwait (DrAsync): a loop over an array that awaits in its body, so each item
 * waits for the one before it. Reported when the iterations don't depend on each other.
 */
export const loopOverArrayWithAwait: Rule<AwaitingLoop> = {
  id: "loop-over-array-with-await",
  detect({ ast, code }) {
    const hits: RuleHit<AwaitingLoop>[] = [];

    function inspect(path: NodePath<Loop>) {
      const body = path.get("body") as NodePath<t.Statement>;
      let awaits = body.isAwaitExpression();
      ownNodes(body, (inner) => {
        if (inner.isAwaitExpression()) awaits = true;
      });
      const fn = path.getFunctionParent();
      if (!awaits || (fn && !hasOwnAwait(fn)) || fn?.node.generator || path.parentPath.isLabeledStatement()) return;

      let list: AwaitingLoop["list"];
      let counter: AwaitingLoop["counter"] = null;
      if (path.isForStatement()) {
        const found = counterLoop(path, code);
        if (!found) return;
        list = { node: found.array, kind: listKind(path, found.array) };
        counter = found.counter;
      } else {
        const each = path.node as t.ForOfStatement | t.ForInStatement;
        if (t.isForOfStatement(each) && each.await) return;
        if (!t.isVariableDeclaration(each.left)) return;
        list = { node: each.right, kind: t.isForInStatement(each) ? "keys" : listKind(path, each.right) };
      }
      const read = readBody(path);
      if (!read) return;

      hits.push({
        message: "Each round of this loop waits for the one before it. The rounds don't depend on each other, so they can run together with `Promise.all`.",
        from: path.node.start!,
        to: body.node.start!,
        target: { path, list, counter, ...read },
      });
    }

    traverse(ast, { ForStatement: inspect, ForOfStatement: inspect, ForInStatement: inspect });
    return hits;
  },
};
