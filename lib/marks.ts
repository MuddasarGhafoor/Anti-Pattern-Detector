import { antiPatternById, type Severity } from "@/content/anti-patterns";
import type { Finding } from "@/lib/detector/types";

/** A finding shown under a line of a static code block. */
export type LineMark = { severity: Severity; message: string };

/** Groups findings by their first line, for `CodeBlock` marks. */
export function marksFromFindings(findings: Finding[]): Map<number, LineMark[]> {
  const marks = new Map<number, LineMark[]>();
  for (const finding of findings) {
    const mark = { severity: antiPatternById[finding.ruleId].severity, message: finding.message };
    marks.set(finding.line, [...(marks.get(finding.line) ?? []), mark]);
  }
  return marks;
}
