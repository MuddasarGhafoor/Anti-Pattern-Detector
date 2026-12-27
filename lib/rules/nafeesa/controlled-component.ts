import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain, staticString, unwrap, valueKind } from "@/lib/detector/ast";
import { functionComponents, readsComeFirst, runsLater, setterCalls, stateVariables, type SetterCall, type StateVariable } from "@/lib/detector/state";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type ControlledField = {
  state: StateVariable;
  /** What the field gives: its text, or whether it's ticked. */
  property: "value" | "checked";
  element: NodePath<t.JSXOpeningElement>;
  valueAttribute: t.JSXAttribute;
  onChange: {
    attribute: t.JSXAttribute;
    handler: NodePath<t.ArrowFunctionExpression | t.FunctionExpression | t.FunctionDeclaration>;
    /** The `setName(event.target.value)` call. */
    call: NodePath<t.CallExpression>;
    /** The declaration of a handler that has a name and is only used here. */
    declaration: t.Statement | null;
  };
  /** Reads in event handlers, and the other changes (like clearing the field). */
  reads: NodePath[];
  writes: SetterCall[];
};

/** Reads `<input value={name} onChange={…} />` around the only render-time use of the state. */
function readField(state: StateVariable, usage: NodePath): Omit<ControlledField, "state" | "reads" | "writes"> | null {
  const attribute = usage.parentPath?.parentPath;
  const element = attribute?.parentPath;
  if (!attribute?.isJSXAttribute() || !element?.isJSXOpeningElement()) return null;
  const property = t.isJSXIdentifier(attribute.node.name) ? attribute.node.name.name : "";
  if (property !== "value" && property !== "checked") return null;
  const tag = t.isJSXIdentifier(element.node.name) ? element.node.name.name : "";
  if (!["input", "textarea", "select"].includes(tag)) return null;

  const attributes = element.node.attributes;
  if (attributes.some((item) => !t.isJSXAttribute(item))) return null;
  const find = (name: string) => (attributes as t.JSXAttribute[]).find((item) => t.isJSXIdentifier(item.name, { name }));
  if (find("ref") || find("key") || find("multiple") || find("defaultValue") || find("defaultChecked")) return null;
  const type = staticString(find("type")?.value) ?? (find("type") ? "?" : "text");
  const isBox = type === "checkbox";
  if (property === "checked" ? !isBox : isBox || ["radio", "number", "range", "file", "?"].includes(type)) return null;

  // The initial value has to be the same kind of value the field gives.
  const { initial } = state;
  if (property === "checked" ? valueKind(initial) !== "boolean" : !isText(initial)) return null;
  if (tag === "select" && staticString(initial) === "" && !hasEmptyOption(element.parent as t.JSXElement)) return null;

  // Always on screen: no condition, list or early return around it.
  const component = state.component.path;
  const body = component.node.body;
  for (let path: NodePath | null = element.parentPath; path && path !== component; path = path.parentPath) {
    if (path.isReturnStatement()) {
      if (!t.isBlockStatement(body) || path.parentPath?.node !== body || path.node !== body.body.at(-1)) return null;
      break;
    }
    if (!path.isJSXElement() && !path.isJSXFragment() && path.node !== body) return null;
  }
  const returns = t.isBlockStatement(body) ? body.body.filter((statement) => t.isIfStatement(statement) || t.isReturnStatement(statement) || t.isSwitchStatement(statement)) : [];
  if (returns.length > 1) return null;

  const change = element.get("attributes").find((item) => item.isJSXAttribute() && t.isJSXIdentifier(item.node.name, { name: "onChange" }));
  const container = change?.isJSXAttribute() ? change.get("value") : null;
  if (!change?.isJSXAttribute() || !container?.isJSXExpressionContainer()) return null;
  let handler: NodePath = container.get("expression") as NodePath;
  let declaration: t.Statement | null = null;
  if (handler.isIdentifier()) {
    const binding = handler.scope.getBinding(handler.node.name);
    if (!binding?.constant || binding.referencePaths.length !== 1) return null;
    if (binding.path.isFunctionDeclaration()) {
      handler = binding.path;
      declaration = binding.path.node;
    } else if (binding.path.isVariableDeclarator() && t.isVariableDeclaration(binding.path.parent) && binding.path.parent.declarations.length === 1) {
      handler = binding.path.get("init") as NodePath;
      declaration = binding.path.parent;
    }
  }
  if (!handler.isArrowFunctionExpression() && !handler.isFunctionExpression() && !handler.isFunctionDeclaration()) return null;
  const [event] = handler.node.params;
  if (!t.isIdentifier(event)) return null;

  // Exactly `setName(event.target.value)`, with nothing changed on the way.
  const call = state.setter.referencePaths
    .map((reference) => reference.parentPath)
    .find((path): path is NodePath<t.CallExpression> => {
      if (!path?.isCallExpression() || path.getFunctionParent()?.node !== handler.node) return false;
      const chain = path.node.arguments[0] ? memberChain(path.node.arguments[0]) : null;
      return chain?.length === 3 && chain[0] === event.name && /^(target|currentTarget)$/.test(chain[1]) && chain[2] === property;
    });
  const isDirect = call && (call.parent === handler.node || (call.parentPath.isExpressionStatement() && call.parentPath.parent === handler.node.body));
  if (!isDirect) return null;
  return { property, element, valueAttribute: attribute.node, onChange: { attribute: change.node, handler, call, declaration } };
}

/** A string: "", or `user.name ?? ""`. */
function isText(node: t.Expression | null): boolean {
  if (!node) return false;
  const value = unwrap(node);
  if (t.isLogicalExpression(value)) return value.operator !== "&&" && staticString(value.right) !== null;
  return staticString(value) !== null;
}

function hasEmptyOption(select: t.JSXElement) {
  return select.children.some(
    (child) =>
      t.isJSXElement(child) &&
      child.openingElement.attributes.some((item) => t.isJSXAttribute(item) && t.isJSXIdentifier(item.name, { name: "value" }) && staticString(item.value) === ""),
  );
}

/**
 * Controlled Component (Khalili et al.): a field whose text is kept in state only to read it when
 * the form is sent. Every key press then renders the whole component again.
 */
export const controlledComponent: Rule<ControlledField> = {
  id: "controlled-component",
  reactOnly: true,
  detect({ components }) {
    const hits: RuleHit<ControlledField>[] = [];
    for (const component of functionComponents(components)) {
      for (const state of stateVariables(component)) {
        const inFields = state.value.referencePaths.filter((path) => !runsLater(path, component));
        if (inFields.length !== 1) continue;
        const field = readField(state, inFields[0]);
        if (!field) continue;

        const reads = state.value.referencePaths.filter((path) => path !== inFields[0]);
        const calls = setterCalls(state, (path) => path.node === field.onChange.call.node || runsLater(path, component));
        const writes = calls?.filter(({ call }) => call.node !== field.onChange.call.node);
        if (!writes || writes.some(({ argument }) => valueKind(argument) === "function" || valueKind(argument) === "null")) continue;
        if (!readsComeFirst(state, reads, writes.map(({ call }) => call))) continue;

        const name = state.value.identifier.name;
        hits.push({
          message: `\`${name}\` is only read in event code, but as state it renders the whole component again on every change. Let the field keep its own value and read it with a ref.`,
          from: field.valueAttribute.start!,
          to: field.valueAttribute.end!,
          target: { state, ...field, reads, writes },
        });
      }
    }
    return hits;
  },
};
