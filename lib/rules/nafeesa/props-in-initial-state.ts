import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isHookCall, memberChain } from "@/lib/detector/ast";
import { removeListItem, removeNode, source } from "@/lib/detector/edits";
import type { ComponentInfo } from "@/lib/detector/react";
import type { Fix, Rule, RuleHit, TextEdit } from "@/lib/detector/types";

/** Whether an expression reads a prop of this function component. */
function readsProp(path: NodePath, component: NodePath<t.Function>): boolean {
  let found = false;
  const check = (inner: NodePath<t.Identifier>) => {
    const binding = inner.scope.getBinding(inner.node.name);
    if (binding?.kind === "param" && binding.scope.path.node === component.node && component.node.params[0]) {
      // Only the first parameter holds props.
      const first = component.get("params")[0];
      if (binding.path === first || binding.path.isDescendant(first)) found = true;
    }
  };
  if (path.isIdentifier()) check(path);
  path.traverse({
    Identifier(inner) {
      if (inner.isReferencedIdentifier()) check(inner);
    },
  });
  return found;
}

/** Whether an expression reads `props.x` / `this.props.x` (class components). */
function readsClassProps(path: NodePath, propsParam: string | null): boolean {
  let found = false;
  const check = (node: t.Node) => {
    const chain = memberChain(node);
    if (!chain) return;
    if ((chain[0] === "this" && chain[1] === "props") || (propsParam && chain[0] === propsParam)) found = true;
  };
  check(path.node);
  path.traverse({
    "MemberExpression|Identifier"(inner) {
      check(inner.node);
    },
  });
  return found;
}

/** useState(props.x) whose setter is never used: the state is just a stale copy of the prop. */
function functionFix(code: string, declarator: NodePath<t.VariableDeclarator>, call: t.CallExpression): Fix | undefined {
  const id = declarator.node.id;
  if (!t.isArrayPattern(id) || !t.isIdentifier(id.elements[0])) return undefined;
  const declaration = declarator.parentPath;
  if (!declaration.isVariableDeclaration() || declaration.node.declarations.length !== 1) return undefined;
  const setter = id.elements[1];
  if (setter && (!t.isIdentifier(setter) || declarator.scope.getBinding(setter.name)?.referenced)) return undefined;
  const argument = call.arguments[0];
  if (!argument || !memberChain(argument)) return undefined;

  const binding = declarator.scope.getBinding(id.elements[0].name);
  if (!binding) return undefined;
  const replacement = source(code, argument);
  const edits: TextEdit[] = [removeNode(code, declaration.node)];
  for (const reference of binding.referencePaths) {
    const property = reference.parentPath;
    if (property?.isObjectProperty({ shorthand: true })) {
      edits.push({ from: property.node.start!, to: property.node.end!, insert: `${id.elements[0].name}: ${replacement}` });
    } else {
      edits.push({ from: reference.node.start!, to: reference.node.end!, insert: replacement });
    }
  }
  return { label: "Use the prop directly", edits };
}

/** Keys that `this.setState` changes anywhere in the class (null = can't tell). */
function keysChangedBySetState(classPath: NodePath<t.Class>): Set<string> | null {
  const keys = new Set<string>();
  let unknown = false;
  classPath.traverse({
    CallExpression(path) {
      const chain = memberChain(path.node.callee);
      if (!chain || chain[0] !== "this" || chain[1] !== "setState") return;
      const argument = path.node.arguments[0];
      if (!t.isObjectExpression(argument)) {
        unknown = true;
        return;
      }
      for (const property of argument.properties) {
        if (t.isObjectProperty(property) && !property.computed && t.isIdentifier(property.key)) keys.add(property.key.name);
        else unknown = true;
      }
    },
  });
  return unknown ? null : keys;
}

/** `this.state = { color: props.color }` never updated: read `this.props.color` instead. */
function classFix(
  code: string,
  classPath: NodePath<t.Class>,
  object: t.ObjectExpression,
  index: number,
  propsParam: string | null,
): Fix | undefined {
  const property = object.properties[index];
  if (!t.isObjectProperty(property) || property.computed || !t.isIdentifier(property.key)) return undefined;
  const chain = memberChain(property.value);
  const prop =
    chain && chain.length === 3 && chain[0] === "this" && chain[1] === "props"
      ? chain[2]
      : chain && chain.length === 2 && chain[0] === propsParam
        ? chain[1]
        : null;
  if (!prop) return undefined;

  const key = property.key.name;
  const changed = keysChangedBySetState(classPath);
  if (!changed || changed.has(key)) return undefined;

  const edits: TextEdit[] = [
    // The last key leaves a clean `{}` (setState may still add keys later).
    object.properties.length === 1
      ? { from: object.start!, to: object.end!, insert: "{}" }
      : removeListItem(code, object.properties, index),
  ];
  let safe = true;
  classPath.traverse({
    MemberExpression(path) {
      const reads = memberChain(path.node);
      if (!reads || reads[0] !== "this" || reads[1] !== "state") return;
      const isWrite = path.parentPath.isAssignmentExpression() && path.key === "left";
      if (reads.length === 2) {
        // `this.state = {...}` is the initial state itself; any other bare use can't be followed.
        if (!isWrite && !(path.parentPath.isMemberExpression() && path.key === "object")) safe = false;
        return;
      }
      if (reads.length === 3 && reads[2] === key) {
        if (isWrite) safe = false;
        else edits.push({ from: path.node.start!, to: path.node.end!, insert: `this.props.${prop}` });
        path.skip();
      }
    },
  });
  if (!safe) return undefined;
  return { label: "Read the prop directly", edits };
}

function checkFunctionComponent(component: ComponentInfo, code: string, hits: RuleHit[]) {
  const fn = component.path as NodePath<t.Function>;
  if (!fn.node.params[0]) return;
  fn.traverse({
    CallExpression(path) {
      if (!isHookCall(path.node, "useState") || !path.node.arguments[0]) return;
      if (path.getFunctionParent()?.node !== fn.node) return;
      const argument = path.get("arguments")[0] as NodePath;
      if (!readsProp(argument, fn)) return;
      const declarator = path.parentPath;
      const id = declarator.isVariableDeclarator() ? declarator.node.id : null;
      const stateName = t.isArrayPattern(id) && t.isIdentifier(id.elements[0]) ? `\`${id.elements[0].name}\`` : "This state";
      hits.push({
        message: `${stateName} starts as a copy of a prop, so it won't update when the parent passes a new value.`,
        from: path.node.start!,
        to: path.node.end!,
        fix: declarator.isVariableDeclarator() ? functionFix(code, declarator, path.node) : undefined,
      });
    },
  });
}

function checkClassComponent(component: ComponentInfo, code: string, hits: RuleHit[]) {
  const classPath = component.path as NodePath<t.Class>;
  const report = (object: NodePath<t.ObjectExpression>, propsParam: string | null) => {
    object.get("properties").forEach((property, index) => {
      if (!readsClassProps(property, propsParam)) return;
      const key = property.isObjectProperty() && t.isIdentifier(property.node.key) ? `\`${property.node.key.name}\`` : "This value";
      hits.push({
        message: `${key} in the initial state is copied from props, so it won't update when the parent passes a new value.`,
        from: property.node.start!,
        to: property.node.end!,
        fix: classFix(code, classPath, object.node, index, propsParam),
      });
    });
  };

  for (const member of classPath.get("body").get("body")) {
    // state = { ... } as a class field
    if (member.isClassProperty() && t.isIdentifier(member.node.key, { name: "state" })) {
      const value = member.get("value");
      if (value.isObjectExpression()) report(value, null);
    }
    // constructor(props) { this.state = { ... } }
    if (member.isClassMethod({ kind: "constructor" })) {
      const param = member.node.params[0];
      const propsParam = t.isIdentifier(param) ? param.name : null;
      member.traverse({
        AssignmentExpression(path) {
          const chain = memberChain(path.node.left);
          if (!chain || chain.join(".") !== "this.state") return;
          const right = path.get("right");
          if (right.isObjectExpression()) report(right, propsParam);
        },
      });
    }
  }
}

/**
 * Props in Initial State: copying props into state when the component is created. The copy
 * goes stale when the parent sends new props (ReactSniffer).
 */
export const propsInInitialState: Rule = {
  id: "props-in-initial-state",
  reactOnly: true,
  detect({ components, code }) {
    const hits: RuleHit[] = [];
    for (const component of components) {
      if (component.kind === "function") checkFunctionComponent(component, code, hits);
      else checkClassComponent(component, code, hits);
    }
    return hits;
  },
};

