import { lineCount, methodCount } from "@/lib/rules/abeera/size";
import type { Rule, RuleHit } from "@/lib/detector/types";

/**
 * Large Component: a component with too many lines or methods (ReactSniffer thresholds:
 * 128 lines, 4 methods). Big components mix concerns and are hard to test.
 */
export const largeComponent: Rule = {
  id: "large-component",
  reactOnly: true,
  detect({ components, settings }) {
    const hits: RuleHit[] = [];
    for (const component of components) {
      const lines = lineCount(component);
      const methods = methodCount(component);
      const reasons: string[] = [];
      if (lines > settings.largeComponentLines) reasons.push(`${lines} lines (limit ${settings.largeComponentLines})`);
      if (methods > settings.largeComponentMethods) {
        reasons.push(`${methods} ${component.kind === "class" ? "methods" : "inner functions"} (limit ${settings.largeComponentMethods})`);
      }
      if (reasons.length === 0) continue;
      hits.push({
        message: `\`${component.name}\` is large: ${reasons.join(" and ")}. Split it into smaller components or hooks.`,
        from: component.nameNode.start!,
        to: component.nameNode.end!,
        line: component.startLine,
        endLine: component.endLine,
      });
    }
    return hits;
  },
};
