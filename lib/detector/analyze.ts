import { antiPatternIds } from "@/content/anti-patterns";
import { removeLeftoverImports } from "@/lib/detector/cleanup";
import { applyEdits, editsOverlap } from "@/lib/detector/edits";
import { LineIndex } from "@/lib/detector/lines";
import { parseCode } from "@/lib/detector/parse";
import { detectReact, findComponents } from "@/lib/detector/react";
import { defaultSettings, type DetectorSettings } from "@/lib/detector/settings";
import type { AnalysisResult, Finding, RuleContext, TextEdit } from "@/lib/detector/types";
import { rules } from "@/lib/rules";

/** Parses the code and runs every enabled rule over it. */
export function analyze(code: string, options: { settings?: DetectorSettings; fileName?: string } = {}): AnalysisResult {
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
    settings,
  };

  const findings: Finding[] = [];
  for (const rule of rules) {
    if (settings.disabled.includes(rule.id)) continue;
    if (rule.reactOnly && !context.isReact) continue;
    let hits;
    try {
      hits = rule.detect(context);
    } catch (error) {
      // One broken rule shouldn't hide the others' results.
      console.error(`Rule ${rule.id} failed`, error);
      continue;
    }
    for (const hit of hits) {
      findings.push({
        key: `${rule.id}:${hit.from}:${hit.to}`,
        ruleId: rule.id,
        message: hit.message,
        from: hit.from,
        to: hit.to,
        line: hit.line ?? lines.lineAt(hit.from),
        endLine: hit.endLine ?? lines.lineAt(Math.max(hit.from, hit.to - 1)),
        fix: hit.fix,
        guide: hit.guide,
      });
    }
  }

  // Same order as the course list, then by position.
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
export async function applyFix(code: string, finding: Finding, fileName?: string): Promise<string> {
  const fix = finding.fix;
  if (!fix) return code;
  if (fix.transform) return fix.transform(code);
  return removeLeftoverImports(code, applyEdits(code, fix.edits ?? []), fileName);
}

/**
 * Applies every automatic fix. Text fixes run in rounds: each round applies the fixes that
 * don't overlap, then the code is analyzed again (fixes can uncover or remove other findings).
 * Formatter fixes (lengthy lines) run last, bottom-up, so earlier offsets stay valid.
 */
export async function fixAll(
  code: string,
  options: { settings?: DetectorSettings; fileName?: string } = {},
): Promise<{ code: string; applied: number }> {
  let current = code;
  let applied = 0;

  for (let round = 0; round < 12; round++) {
    const result = analyze(current, options);
    if (!result.ok) break;

    const chosen: TextEdit[] = [];
    let count = 0;
    for (const finding of result.findings) {
      const edits = finding.fix?.edits;
      if (!edits?.length || finding.fix?.guess) continue;
      if (edits.some((edit) => chosen.some((taken) => editsOverlap(edit, taken)))) continue;
      chosen.push(...edits);
      count++;
    }
    if (count === 0) break;

    const next = removeLeftoverImports(current, applyEdits(current, chosen), options.fileName);
    // Never keep a round that breaks the code (or adds syntax problems).
    if (!parsesAsWell(current, next, options.fileName)) break;
    current = next;
    applied += count;
  }

  const result = analyze(current, options);
  if (result.ok) {
    const transforms = result.findings.filter((finding) => finding.fix?.transform).sort((a, b) => b.from - a.from);
    for (const finding of transforms) {
      try {
        const next = await finding.fix!.transform!(current);
        if (next !== current) {
          current = next;
          applied++;
        }
      } catch {
        // The formatter couldn't handle this line; leave it.
      }
    }
  }

  return { code: current, applied };
}

function parsesAsWell(before: string, after: string, fileName?: string) {
  const old = parseCode(before, fileName);
  const next = parseCode(after, fileName);
  if (!next.ok) return false;
  return !old.ok || next.warnings.length <= old.warnings.length;
}
