import type { Rule, RuleHit } from "@/lib/detector/types";

/**
 * Inheritance Instead of Composition: a component that extends another component (not
 * React.Component / PureComponent) to reuse code. React recommends composition: props,
 * children, and custom hooks (ReactSniffer).
 */
export const inheritanceInsteadOfComposition: Rule = {
  id: "inheritance-instead-of-composition",
  reactOnly: true,
  detect({ components }) {
    const hits: RuleHit[] = [];
    for (const component of components) {
      if (component.kind !== "class" || component.extendsReact || !component.superClassName) continue;
      const superClass = (component.path.node as { superClass?: { start?: number | null; end?: number | null } }).superClass!;
      hits.push({
        message: `\`${component.name}\` extends \`${component.superClassName}\` to reuse its code. Compose components with props, children or hooks instead.`,
        from: superClass.start!,
        to: superClass.end!,
      });
    }
    return hits;
  },
};
