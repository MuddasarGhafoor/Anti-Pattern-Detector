import { antiPatternIds } from "@/content/anti-patterns";
import { removeLeftoverImports } from "@/lib/detector/cleanup";
import { applyEdits, editsOverlap } from "@/lib/detector/edits";
import { LineIndex } from "@/lib/detector/lines";
import { parseCode } from "@/lib/detector/parse";
import { detectReact, findComponents } from "@/lib/detector/react";
import { defaultSettings, type DetectorSettings } from "@/lib/detector/settings";
import type { AnalysisResult, Finding, RuleContext, TextEdit } from "@/lib/detector/types";
import { canFix } from "@/lib/edition";
import { fixFor } from "@/lib/fixes";
import { rules } from "@/lib/rules";

export type AnalyzeOptions = {
  settings?: DetectorSettings;
  fileName?: string;
  /** Whether to attach fixes. Default: what this version of the site offers. */
  fixes?: boolean;
};

/** Parses the code and runs every enabled rule over it. */
export function analyze(code: string, options: AnalyzeOptions = {}): AnalysisResult {
  const settings = options.settings ?? defaultSettings;
  const withFixes = options.fixes ?? canFix;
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
          fix: withFixes ? fixFor(rule.id, hit.target, context) : undefined,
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

/** Applies one finding's fix. */
export function applyFix(code: string, finding: Finding, fileName?: string): string {
  if (!finding.fix) return code;
  return removeLeftoverImports(code, applyEdits(code, finding.fix.edits), fileName);
}

/** Rounds of "Fix all" before it stops (each round fixes at least one finding). */
const MAX_ROUNDS = 60;

const sameEdit = (a: TextEdit, b: TextEdit) => a.from === b.from && a.to === b.to && a.insert === b.insert;

/**
 * Applies every automatic fix in rounds: each round applies the fixes that don't overlap, then
 * the code is analyzed again (a fix can remove other findings, or make a further one possible).
 */
export function fixAll(code: string, options: Omit<AnalyzeOptions, "fixes"> = {}): { code: string; applied: number } {
  let current = code;
  let applied = 0;

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const result = analyze(current, { ...options, fixes: true });
    if (!result.ok) break;

    const chosen: TextEdit[] = [];
    let count = 0;
    for (const { fix } of result.findings) {
      if (!fix) continue;
      // An edit another fix already makes (the same import) isn't a conflict.
      const edits = fix.edits.filter((edit) => !(edit.shared && chosen.some((taken) => taken.shared && sameEdit(edit, taken))));
      if (edits.some((edit) => chosen.some((taken) => editsOverlap(edit, taken)))) continue;
      chosen.push(...edits);
      count++;
    }
    if (count === 0) break;

    const next = removeLeftoverImports(current, applyEdits(current, chosen), options.fileName);
    // Never keep a round that breaks the code (or adds syntax problems).
    if (next === current || !parsesAsWell(current, next, options.fileName)) break;
    current = next;
    applied += count;
  }

  return { code: current, applied };
}

function parsesAsWell(before: string, after: string, fileName?: string) {
  const old = parseCode(before, fileName);
  const next = parseCode(after, fileName);
  if (!next.ok) return false;
  return !old.ok || next.warnings.length <= old.warnings.length;
}
