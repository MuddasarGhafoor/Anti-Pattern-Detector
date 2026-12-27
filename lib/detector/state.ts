import type { Binding, NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isHookCall, unwrap } from "@/lib/detector/ast";
import { ownNodes } from "@/lib/detector/promises";
import type { ComponentInfo } from "@/lib/detector/react";

export type FunctionComponent = ComponentInfo & { path: NodePath<t.Function> };

/** `const [name, setName] = useState(initial)` at the top level of a component. */
export type StateVariable = {
  component: FunctionComponent;
  declarator: NodePath<t.VariableDeclarator>;
  call: t.CallExpression;
  initial: t.Expression | null;
  value: Binding;
  setter: Binding;
};

/** One `setName(…)` call that a ref can replace. */
export type SetterCall = { call: NodePath<t.CallExpression>; argument: t.Expression };

export function functionComponents(components: ComponentInfo[]): FunctionComponent[] {
  return components.filter((component): component is FunctionComponent => component.kind === "function" && !(component.path.node as t.Function).async);
}

/** The declarators written directly in a component's body. */
export function topLevelDeclarators(component: FunctionComponent): NodePath<t.VariableDeclarator>[] {
  const body = component.path.get("body") as NodePath<t.Node>;
  if (!body.isBlockStatement()) return [];
  return body.get("body").flatMap((statement) => (statement.isVariableDeclaration() ? statement.get("declarations") : []));
}

/** The state of a component, for hooks written as `const [value, setValue] = useState(…)`. */
export function stateVariables(component: FunctionComponent): StateVariable[] {
  const found: StateVariable[] = [];
  for (const declarator of topLevelDeclarators(component)) {
    const { id, init } = declarator.node;
    if (!isHookCall(init, "useState") || !t.isArrayPattern(id) || id.elements.length !== 2) continue;
    const [value, setter] = id.elements;
    if (!t.isIdentifier(value) || !t.isIdentifier(setter)) continue;
    const valueBinding = declarator.scope.getBinding(value.name);
    const setterBinding = declarator.scope.getBinding(setter.name);
    const [initial] = unwrap(init) === init ? init.arguments : [];
    if (!valueBinding?.constant || !setterBinding?.constant || (initial && !t.isExpression(initial))) continue;
    found.push({ component, declarator, call: init, initial: (initial as t.Expression | undefined) ?? null, value: valueBinding, setter: setterBinding });
  }
  return found;
}

/** The function closest to the component that contains the path (null when it's in the component itself). */
function outermostFunction(path: NodePath, component: FunctionComponent): NodePath<t.Function> | null {
  let found: NodePath<t.Function> | null = null;
  for (let current = path.getFunctionParent(); current && current.node !== component.path.node; current = current.getFunctionParent()) found = current;
  return found;
}

const isHandlerName = (name: t.Node) => t.isJSXIdentifier(name) && /^on[A-Z]/.test(name.name);

/**
 * Whether code only runs later, after a render: in an event handler, or in a local function that
 * only event handlers use. With `effects`, code in useEffect counts too.
 */
export function runsLater(path: NodePath, component: FunctionComponent, effects = false, seen = new Set<t.Node>()): boolean {
  const fn = outermostFunction(path, component);
  if (!fn) return false;
  if (seen.has(fn.node)) return true;
  seen.add(fn.node);
  const parent = fn.parentPath;

  // onClick={() => …}
  if (parent?.isJSXExpressionContainer() && parent.parentPath.isJSXAttribute()) return isHandlerName(parent.parentPath.node.name);
  if (effects && parent?.isCallExpression() && fn.key === 0 && parent.node.arguments.length === 2) {
    if (isHookCall(parent.node, "useEffect") || isHookCall(parent.node, "useLayoutEffect")) return true;
  }

  const name = fn.isFunctionDeclaration() ? fn.node.id?.name : parent?.isVariableDeclarator() && t.isIdentifier(parent.node.id) ? parent.node.id.name : null;
  const binding = name ? component.path.scope.getBinding(name) ?? fn.parentPath?.scope.getBinding(name) : null;
  if (!binding?.constant || binding.referencePaths.length === 0) return false;
  return binding.referencePaths.every((reference) => {
    const container = reference.parentPath;
    if (container?.isJSXExpressionContainer() && container.parentPath.isJSXAttribute()) return isHandlerName(container.parentPath.node.name);
    return runsLater(reference, component, effects, seen);
  });
}

/**
 * The setter calls of a state variable, when each one can become an assignment. Null when the
 * setter is passed around or used in another way.
 */
export function setterCalls(state: StateVariable, isAllowed: (path: NodePath) => boolean): SetterCall[] | null {
  const calls: SetterCall[] = [];
  for (const reference of state.setter.referencePaths) {
    const call = reference.parentPath;
    if (!call?.isCallExpression() || reference.key !== "callee" || call.node.arguments.length !== 1) return null;
    const [argument] = call.node.arguments;
    if (!t.isExpression(argument) || !isAllowed(call)) return null;
    // Its result isn't used: a statement, or the body of `() => setName("")`.
    if (!call.parentPath.isExpressionStatement() && !(call.parentPath.isArrowFunctionExpression() && call.key === "body")) return null;
    calls.push({ call, argument });
  }
  return calls;
}

/** Whether something before this point in the same function waits, so the component may be gone by now. */
export function comesAfterAwait(path: NodePath): boolean {
  const fn = path.getFunctionParent();
  let waits = false;
  if (fn) ownNodes(fn, (inner) => {
    if (inner.isAwaitExpression() && inner.node.end! <= path.node.start!) waits = true;
  });
  return waits;
}

/**
 * State keeps its old value until the next render; a ref changes at once. The two only behave the
 * same when a function reads the value before it changes it, and before it waits for something.
 */
export function readsComeFirst(state: StateVariable, reads: NodePath[], writes: NodePath[]): boolean {
  return reads.every((read) => {
    const fn = outermostFunction(read, state.component);
    if (!fn) return false;
    const at = read.node.start!;
    // The read inside `setName(name + 1)` belongs to that write, so it still comes first.
    if (writes.some((write) => outermostFunction(write, state.component) === fn && write.node.end! <= at)) return false;
    return !comesAfterAwait(read);
  });
}
