import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { propNames } from "@/lib/rules/abeera/size";
import type { Rule, RuleHit } from "@/lib/detector/types";

/**
 * Too Many Props: a component that takes (or is passed) more props than the limit usually
 * does too much and is hard to reuse (ReactSniffer threshold: 13).
 */
export const tooManyProps: Rule = {
  id: "too-many-props",
  reactOnly: true,
  detect({ ast, components, settings }) {
    const hits: RuleHit[] = [];
    const limit = settings.maxProps;

    for (const component of components) {
      const names = propNames(component);
      if (names.length <= limit) continue;
      hits.push({
        message: `\`${component.name}\` takes ${names.length} props (limit ${limit}). Group related props into objects or split the component.`,
        from: component.nameNode.start!,
        to: component.nameNode.end!,
        line: component.startLine,
        endLine: component.endLine,
      });
    }

    traverse(ast, {
      JSXOpeningElement(path) {
        const name = path.node.name;
        const label = t.isJSXIdentifier(name) ? name.name : t.isJSXMemberExpression(name) ? "component" : null;
        if (!label || (t.isJSXIdentifier(name) && !/^[A-Z]/.test(label))) return;
        const count = path.node.attributes.filter(
          (attribute) => t.isJSXAttribute(attribute) && !t.isJSXIdentifier(attribute.name, { name: "key" }),
        ).length;
        if (count <= limit) return;
        hits.push({
          message: `\`<${label}>\` is passed ${count} props (limit ${limit}).`,
          from: name.start!,
          to: name.end!,
          line: path.node.loc!.start.line,
          endLine: path.node.loc!.end.line,
        });
      },
    });
    return hits;
  },
};
