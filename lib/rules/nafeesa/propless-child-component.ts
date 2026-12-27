import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain } from "@/lib/detector/ast";
import { attributeName, canMemoize, usages } from "@/lib/detector/memo";
import { ownNodes } from "@/lib/detector/promises";
import { functionComponents, type FunctionComponent } from "@/lib/detector/state";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type MemoTarget = { child: FunctionComponent };

/** Whether a component can render again: it has props, or uses a hook. */
function canRenderAgain(component: FunctionComponent) {
  if (component.path.node.params.length > 0) return true;
  let hooks = false;
  ownNodes(component.path, (path) => {
    if (path.isCallExpression() && /^use([A-Z]|$)/.test(memberChain(path.node.callee)?.at(-1) ?? "")) hooks = true;
  });
  return hooks;
}

/**
 * Propless Child Component (Khalili et al.): a component without props always draws the same for
 * its parent, but React still renders it again each time the parent renders.
 */
export const proplessChildComponent: Rule<MemoTarget> = {
  id: "propless-child-component",
  reactOnly: true,
  detect({ ast, components }) {
    const hits: RuleHit<MemoTarget>[] = [];
    const seen = new Set<t.Node>();
    for (const { child, parent, attributes, element } of usages(ast, functionComponents(components), traverse)) {
      if (child.path.node.params.length > 0 || seen.has(child.path.node)) continue;
      if (attributes.some((attribute) => attributeName(attribute.node) !== "key") || element.node.children.length > 0) continue;
      if (!canRenderAgain(parent) || !canMemoize(child)) continue;
      seen.add(child.path.node);
      hits.push({
        message: `\`${child.name}\` takes no props, but it renders again every time \`${parent.name}\` does. \`memo\` skips those renders.`,
        from: child.nameNode.start!,
        to: child.nameNode.end!,
        target: { child },
      });
    }
    return hits;
  },
};
