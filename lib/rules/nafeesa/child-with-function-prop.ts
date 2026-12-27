import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import {
  allowsHook,
  attributeName,
  attributeValue,
  canMemoize,
  dependencies,
  hasNewValues,
  isMemoized,
  localFunction,
  planCallback,
  usages,
  type CallbackPlan,
} from "@/lib/detector/memo";
import { functionComponents, stateVariables, type FunctionComponent } from "@/lib/detector/state";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type FunctionProp = {
  /** The child to wrap in memo (null when it already is). */
  child: FunctionComponent | null;
  /** Local functions to wrap in useCallback. */
  plan: CallbackPlan;
  /** A function written in the prop itself: it moves in front of this statement. */
  inline: { fn: NodePath<t.Function>; attribute: t.JSXAttribute; deps: string[]; before: t.Statement } | null;
};

/** The top-level statement of the component that draws the element, when the element is always drawn by it. */
function drawingStatement(attribute: NodePath, component: FunctionComponent): t.Statement | null {
  if (attribute.getFunctionParent()?.node !== component.path.node) return null;
  const statement = attribute.findParent((path) => path.parentPath?.node === component.path.node.body);
  return statement?.isStatement() ? statement.node : null;
}

/**
 * Child with Function Prop (Khalili et al.): the parent creates a function and gives it to a
 * child. It's a new function on every render, so the child always renders again.
 */
export const childWithFunctionProp: Rule<FunctionProp> = {
  id: "child-with-function-prop",
  reactOnly: true,
  detect({ ast, components }) {
    const hits: RuleHit<FunctionProp>[] = [];
    const all = functionComponents(components);

    for (const usage of usages(ast, all, traverse)) {
      const { child, parent } = usage;
      if (hasNewValues(usage)) continue;
      const memoized = isMemoized(child);
      if (!memoized && !canMemoize(child)) continue;
      const setters = stateVariables(parent).map((state) => state.setter);

      // Every function among the props needs a fix, or memo() still sees a new one.
      const found: { attribute: t.JSXAttribute; target: FunctionProp }[] = [];
      let possible = true;
      for (const attribute of usage.attributes) {
        const value = attributeValue(attribute);
        if (!value) continue;
        const target: FunctionProp = { child: memoized ? null : child, plan: { wrap: [] }, inline: null };

        if (value.isArrowFunctionExpression() || value.isFunctionExpression()) {
          const before = drawingStatement(attribute, parent);
          const needs = before && allowsHook(parent, before.start!) ? dependencies(value as NodePath<t.Function>, parent, before.start!) : null;
          if (!before || !needs || value.node.generator) possible = false;
          else {
            for (const binding of needs.functions) if (!planCallback(binding, parent, target.plan)) possible = false;
            target.inline = { fn: value as NodePath<t.Function>, attribute: attribute.node, deps: needs.deps, before };
            found.push({ attribute: attribute.node, target });
          }
        } else if (value.isIdentifier()) {
          const binding = value.scope.getBinding(value.node.name);
          if (!binding) continue;
          if (setters.includes(binding)) {
            if (!memoized) found.push({ attribute: attribute.node, target });
          } else if (localFunction(binding, parent)) {
            if (planCallback(binding, parent, target.plan)) found.push({ attribute: attribute.node, target });
            else possible = false;
          }
        }
      }
      if (!possible) continue;

      for (const { attribute, target } of found) {
        const name = attributeName(attribute);
        const isNew = target.plan.wrap.length > 0 || target.inline !== null;
        hits.push({
          message: isNew
            ? `\`${name}\` is a new function each time \`${parent.name}\` renders, so \`${child.name}\` always renders again too.`
            : `\`${child.name}\` gets the same function every time, but still renders again whenever \`${parent.name}\` does.`,
          from: attribute.start!,
          to: attribute.end!,
          target,
        });
      }
    }
    return hits;
  },
};
