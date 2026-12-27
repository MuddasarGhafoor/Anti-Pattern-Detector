import { antiPatternIds } from "@/content/anti-patterns";
import { LineIndex } from "@/lib/detector/lines";
import { parseCode } from "@/lib/detector/parse";
import { detectReact, findComponents } from "@/lib/detector/react";
import { defaultSettings, type DetectorSettings } from "@/lib/detector/settings";
import type { AnalysisResult, Finding, RuleContext } from "@/lib/detector/types";
import { rules } from "@/lib/rules";

export type AnalyzeOptions = {
  settings?: DetectorSettings;
  fileName?: string;
};

/** Parses the code and runs every enabled rule over it. */
export function analyze(code: string, options: AnalyzeOptions = {}): AnalysisResult {
  const settings = options.settings ?? defaultSettings;
  const lines = new LineIndex(code);
  const parsed = parseCode(code, options.fileName);
  if (!parsed.ok) return { ok: false, error: parsed.error, lineCount: lines.count };

  const components = findComponents(parsed.ast);
  const context: RuleContext = {
    code,
    ast: parsed.ast,
    lines,
    language: parsed.language,
    isReact: detectReact(parsed.ast, components),
    components,
  };

  const findings: Finding[] = [];
  for (const rule of rules) {
    if (settings.disabled.includes(rule.id)) continue;
    if (rule.reactOnly && !context.isReact) continue;
    try {
      for (const hit of rule.detect(context)) {
        findings.push({
          key: `${rule.id}:${hit.from}:${hit.to}`,
          ruleId: rule.id,
          message: hit.message,
          from: hit.from,
          to: hit.to,
          line: lines.lineAt(hit.from),
          endLine: lines.lineAt(Math.max(hit.from, hit.to - 1)),
        });
      }
    } catch (error) {
      // One broken rule shouldn't hide the others' results.
      console.error(`Rule ${rule.id} failed`, error);
    }
  }

  // By position, then in the order of the course list.
  const order = new Map(antiPatternIds.map((id, index) => [id, index]));
  findings.sort((a, b) => a.from - b.from || order.get(a.ruleId)! - order.get(b.ruleId)!);

  return {
    ok: true,
    findings,
    language: parsed.language,
    isReact: context.isReact,
    componentCount: components.length,
    lineCount: lines.count,
    warnings: parsed.warnings,
  };
}
