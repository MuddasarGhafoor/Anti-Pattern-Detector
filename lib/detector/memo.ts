import type { Binding, NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain, unwrap, usesArgumentsOrNewTarget, usesThis, valueKind } from "@/lib/detector/ast";
import { outerRange } from "@/lib/detector/edits";
import { containsReturn } from "@/lib/detector/promises";
import type { FunctionComponent } from "@/lib/detector/state";
import type { TextEdit } from "@/lib/detector/types";

// ───────────── Wrapping a component in memo() ─────────────

/** The variable that holds a component (looked up outside it: `memo(function Card() {})` also names itself inside). */
export const componentBinding = (component: FunctionComponent): Binding | undefined => component.path.parentPath?.scope.getBinding(component.name);

/** Whether a component is already wrapped: `memo(…)`, or `export default memo(Card)`. */
export function isMemoized(component: FunctionComponent): boolean {
  const isMemoCall = (path: NodePath | null | undefined) =>
    !!path?.isCallExpression() && memberChain(path.node.callee)?.at(-1) === "memo";
  if (isMemoCall(component.path.parentPath) || isMemoCall(component.path.parentPath?.parentPath)) return true;
  return componentBinding(component)?.referencePaths.some((reference) => isMemoCall(reference.parentPath)) ?? false;
}

/**
 * Whether memo() can go around a component where it's declared: at the top level of the file, and
 * not used before that line while the file loads (a const can't be, a function can).
 */
export function canMemoize(component: FunctionComponent): boolean {
  const { path } = component;
  const { node, parentPath } = path;
  if (node.generator || node.async || node.typeParameters) return false;
  const declaration = path.isFunctionDeclaration() ? path : parentPath?.isVariableDeclarator() ? parentPath.parentPath : null;
  const holder = declaration?.parentPath;
  const atTop = holder?.isProgram() || (holder?.isExportNamedDeclaration() ?? false) || (holder?.isExportDefaultDeclaration() ?? false);
  if (!declaration || !atTop || (path.isFunctionDeclaration() && !path.node.id)) return false;
  const binding = componentBinding(component);
  if (!binding?.constant || isMemoized(component)) return false;
  return binding.referencePaths.every((reference) => {
    // `export function Card` and `export { Card }` don't run anything.
    if (reference.isExportDeclaration() || reference.parentPath?.isExportSpecifier()) return true;
    return reference.node.start! > node.start! || reference.getFunctionParent() !== null;
  });
}

/** Edits that wrap a component in memo(). `memo` is how the file calls it. */
export function memoEdits(code: string, component: FunctionComponent, memo: string): TextEdit[] {
  const { path, name } = component;
  const node = path.node;
  if (!path.isFunctionDeclaration()) {
    const range = outerRange(code, node);
    return [
      { from: range.from, to: range.from, insert: `${memo}(`, shared: true },
      { from: range.to, to: range.to, insert: ")", shared: true },
    ];
  }
  const isDefault = path.parentPath.isExportDefaultDeclaration();
  return [
    { from: isDefault ? path.parentPath.node.start! : node.start!, to: node.start!, insert: `const ${name} = ${memo}(`, shared: true },
    { from: node.end!, to: node.end!, insert: isDefault ? `);\n\nexport default ${name};` : ");", shared: true },
  ];
}

// ───────────── Where components are rendered ─────────────

export type Usage = {
  element: NodePath<t.JSXElement>;
  attributes: NodePath<t.JSXAttribute>[];
  parent: FunctionComponent;
  child: FunctionComponent;
};

/** The component of this file that contains the path. */
function enclosingComponent(path: NodePath, components: FunctionComponent[]): FunctionComponent | null {
  for (let fn = path.getFunctionParent(); fn; fn = fn.getFunctionParent()) {
    const found = components.find((component) => component.path.node === fn.node);
    if (found) return found;
  }
  return null;
}

/** Every place where a component of this file renders another one. */
export function usages(ast: t.File, components: FunctionComponent[], traverse: typeof import("@babel/traverse").default): Usage[] {
  const found: Usage[] = [];
  traverse(ast, {
    JSXElement(element) {
      const { name } = element.node.openingElement;
      if (!t.isJSXIdentifier(name)) return;
      const binding = element.scope.getBinding(name.name);
      const child = components.find((component) => component.name === name.name && componentBinding(component) === binding);
      const parent = child && enclosingComponent(element, components);
      if (!child || !parent || parent === child) return;
      const attributes = element.get("openingElement").get("attributes");
      if (attributes.some((attribute) => !attribute.isJSXAttribute())) return;
      found.push({ element, attributes: attributes as NodePath<t.JSXAttribute>[], parent, child });
    },
  });
  return found;
}

/** The expression in `prop={…}`. */
export function attributeValue(attribute: NodePath<t.JSXAttribute>): NodePath<t.Expression> | null {
  const container = attribute.get("value");
  if (!container.isJSXExpressionContainer()) return null;
  const expression = container.get("expression");
  return expression.isExpression() ? expression : null;
}

export const attributeName = (attribute: t.JSXAttribute) => (t.isJSXIdentifier(attribute.name) ? attribute.name.name : "");

/** Children, objects, arrays and JSX written in place are new on every render, so memo() can't help. */
export function hasNewValues(usage: Usage): boolean {
  if (usage.element.node.children.some((child) => !t.isJSXText(child) || child.value.trim() !== "")) return true;
  return usage.attributes.some((attribute) => {
    if (attribute.node.value && t.isJSXElement(attribute.node.value)) return true;
    const kind = valueKind(attributeValue(attribute)?.node);
    return kind === "object" || kind === "array" || kind === "jsx" || kind === "class" || kind === "regexp";
  });
}

// ───────────── Wrapping a function in useCallback() ─────────────

/** What a callback needs from its component, and the local functions that need wrapping first. */
export type CallbackPlan = {
  /** Functions to wrap, with the names each one depends on. */
  wrap: { binding: Binding; fn: NodePath<t.Function>; deps: string[] }[];
};

const stableHooks = new Set(["useRef", "useState", "useReducer", "useTransition"]);

/** Whether a name always holds the same thing: a ref, or the setter/dispatch of a state hook. */
function isStable(binding: Binding): boolean {
  if (!binding.path.isVariableDeclarator()) return false;
  const { id, init } = binding.path.node;
  const call = init && unwrap(init);
  const hook = t.isCallExpression(call) ? memberChain(call.callee)?.at(-1) : null;
  if (!hook || !stableHooks.has(hook)) return false;
  if (hook === "useRef") return true;
  return t.isArrayPattern(id) && t.isIdentifier(id.elements[1], { name: binding.identifier.name });
}

/** A function declared directly in the component: `function save() {}` or `const save = () => {}`. */
export function localFunction(binding: Binding, component: FunctionComponent): NodePath<t.Function> | null {
  if (!binding.constant) return null;
  const { path } = binding;
  const statement = path.isFunctionDeclaration() ? path : path.isVariableDeclarator() ? path.parentPath : null;
  if (!statement || statement.parentPath?.node !== component.path.node.body) return null;
  if (path.isFunctionDeclaration()) return path;
  const init = path.get("init") as NodePath;
  if (statement.isVariableDeclaration() && statement.node.declarations.length !== 1) return null;
  return init.isArrowFunctionExpression() || init.isFunctionExpression() ? (init as NodePath<t.Function>) : null;
}

/** Whether a hook can be called at this statement: no `return` comes before it. */
export function allowsHook(component: FunctionComponent, at: number): boolean {
  const body = component.path.node.body;
  if (!t.isBlockStatement(body)) return false;
  return !body.body.some((statement) => statement.start! < at && statement.end! <= at && containsReturn(statement) && !t.isFunctionDeclaration(statement));
}

/** The names from its component that a function uses, and the local functions among them. */
export function dependencies(fn: NodePath<t.Function>, component: FunctionComponent, at: number): { deps: string[]; functions: Binding[] } | null {
  const deps = new Set<string>();
  const functions: Binding[] = [];
  let possible = true;

  fn.traverse({
    enter(path) {
      if (!path.isIdentifier() && !path.isJSXIdentifier()) return;
      if (!path.isReferenced() && !path.parentPath?.isAssignmentExpression() && !path.parentPath?.isUpdateExpression()) return;
      const binding = path.scope.getBinding(path.node.name);
      if (!binding || binding.path.findParent((parent) => parent.node === fn.node) || binding.identifier === (fn.node as t.FunctionDeclaration).id) return;
      if (binding.path.node === fn.node || (binding.path.isVariableDeclarator() && binding.path.node.init === fn.node)) return;
      const inComponent = binding.scope === component.path.scope || binding.scope.path.findParent((parent) => parent.node === component.path.node);
      if (!inComponent) return;
      // Changing a component's variable from a callback doesn't work with useCallback.
      if (!binding.constant) possible = false;
      if (isStable(binding)) return;
      // The dependency list is read right away, so everything in it has to exist by then.
      if (binding.kind !== "param" && binding.identifier.start! > at) possible = false;
      const kind = binding.path.isVariableDeclarator() ? valueKind(binding.path.node.init) : null;
      if (kind === "object" || kind === "array" || kind === "jsx") possible = false;

      const inner = localFunction(binding, component);
      if (inner) {
        if (!functions.includes(binding)) functions.push(binding);
      } else if (binding.path.isFunctionDeclaration() || kind === "function") possible = false;

      // `props.onSave` is more exact than `props`, which is new on every render.
      const member = path.parentPath;
      const isProps = binding.kind === "param" && binding.identifier === component.path.node.params[0];
      if (isProps && member?.isMemberExpression() && path.key === "object" && !member.node.computed && t.isIdentifier(member.node.property)) {
        deps.add(`${path.node.name}.${member.node.property.name}`);
      } else deps.add(path.node.name);
    },
  });
  return possible ? { deps: [...deps], functions } : null;
}

/** Plans the useCallback() calls for a local function and the local functions it uses. */
export function planCallback(binding: Binding, component: FunctionComponent, plan: CallbackPlan = { wrap: [] }, open: Binding[] = []): CallbackPlan | null {
  if (plan.wrap.some((item) => item.binding === binding)) return plan;
  const fn = localFunction(binding, component);
  if (!fn || fn.node.generator || open.includes(binding)) return null;
  const at = binding.path.node.start!;
  if (!allowsHook(component, at)) return null;
  if (fn.isFunctionDeclaration()) {
    if (fn.node.typeParameters || usesThis(fn) || usesArgumentsOrNewTarget(fn)) return null;
    // It becomes a const, so the render itself can't use it earlier any more.
    if (binding.referencePaths.some((reference) => reference.node.start! < at && reference.getFunctionParent()?.node === component.path.node)) return null;
  }
  const needs = dependencies(fn, component, at);
  if (!needs) return null;
  for (const other of needs.functions) {
    if (!planCallback(other, component, plan, [...open, binding])) return null;
  }
  plan.wrap.push({ binding, fn, deps: needs.deps });
  return plan;
}

/** Edits that wrap each planned function in useCallback(). */
export function callbackEdits(code: string, plan: CallbackPlan, useCallback: string): TextEdit[] {
  return plan.wrap.flatMap(({ binding, fn, deps }) => {
    const { node } = fn;
    const end = `, [${deps.join(", ")}])`;
    if (!fn.isFunctionDeclaration()) {
      const range = outerRange(code, node);
      return [
        { from: range.from, to: range.from, insert: `${useCallback}(`, shared: true as const },
        { from: range.to, to: range.to, insert: end, shared: true as const },
      ];
    }
    const params = code.indexOf("(", fn.node.id!.end!);
    return [
      { from: node.start!, to: params, insert: `const ${binding.identifier.name} = ${useCallback}(${node.async ? "async " : ""}`, shared: true as const },
      { from: node.body.start!, to: node.body.start!, insert: "=> ", shared: true as const },
      { from: node.end!, to: node.end!, insert: `${end};`, shared: true as const },
    ];
  });
}
