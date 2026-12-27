import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { unwrap, valueKind } from "@/lib/detector/ast";
import { attributeName, attributeValue, canMemoize, hasNewValues, usages, type Usage } from "@/lib/detector/memo";
import { functionComponents, stateVariables, type StateVariable } from "@/lib/detector/state";
import type { Rule, RuleHit } from "@/lib/detector/types";
import type { MemoTarget } from "@/lib/rules/nafeesa/propless-child-component";

/** The state variable an expression reads a part of: `user.address`, `todos[0]` or an item of `todos.map(…)`. */
function partOfState(value: NodePath, states: StateVariable[]): StateVariable | null {
  const stateOf = (node: t.Node) => {
    const name = unwrap(node);
    if (!t.isIdentifier(name)) return null;
    const binding = value.scope.getBinding(name.name);
    return states.find((state) => state.value === binding) ?? null;
  };
  const node = unwrap(value.node);
  if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) return t.isSuper(node.object) ? null : stateOf(node.object);

  // todos.map((todo) => <Item todo={todo} />), also after .filter() and the like.
  if (!t.isIdentifier(node)) return null;
  const binding = value.scope.getBinding(node.name);
  const fn = binding?.scope.path;
  if (binding?.kind !== "param" || !fn?.isFunction() || fn.node.params[0] !== binding.identifier || !fn.parentPath?.isCallExpression()) return null;
  let list: t.Node = fn.parentPath.node.callee;
  if (!t.isMemberExpression(list) || !t.isIdentifier(list.property) || !/^(map|flatMap)$/.test(list.property.name)) return null;
  list = list.object;
  for (let call = unwrap(list); t.isCallExpression(call) && t.isMemberExpression(call.callee); call = unwrap(list)) {
    if (!t.isIdentifier(call.callee.property) || !/^(filter|slice|toSorted|toReversed)$/.test(call.callee.property.name)) return null;
    list = call.callee.object;
  }
  return stateOf(list);
}

/** Whether one of the props is a function that's new on every render (Child with Function Prop covers named ones). */
const hasInlineFunction = (usage: Usage) => usage.attributes.some((attribute) => valueKind(attributeValue(attribute)?.node) === "function");

/**
 * Child with Object or Array Prop (Khalili et al.): the parent keeps an object or array in state
 * and gives a part of it to a child. When another part changes, the child renders again too.
 */
export const childWithObjectOrArrayProp: Rule<MemoTarget> = {
  id: "child-with-object-or-array-prop",
  reactOnly: true,
  detect({ ast, components }) {
    const hits: RuleHit<MemoTarget>[] = [];
    const seen = new Set<t.Node>();
    const all = functionComponents(components);
    const states = new Map(all.map((component) => [component, stateVariables(component)]));

    for (const usage of usages(ast, all, traverse)) {
      const { child, parent } = usage;
      if (seen.has(child.path.node) || child.path.node.params.length === 0) continue;
      if (hasNewValues(usage) || hasInlineFunction(usage) || !canMemoize(child)) continue;
      for (const attribute of usage.attributes) {
        const value = attributeValue(attribute);
        if (!value || attributeName(attribute.node) === "key") continue;
        const state = partOfState(value, states.get(parent) ?? []);
        if (!state) continue;
        seen.add(child.path.node);
        hits.push({
          message: `\`${child.name}\` gets only a part of \`${state.value.identifier.name}\`, but renders again when any other part changes. \`memo\` compares the props first.`,
          from: attribute.node.start!,
          to: attribute.node.end!,
          target: { child },
        });
        break;
      }
    }
    return hits;
  },
};
