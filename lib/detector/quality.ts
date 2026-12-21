import { antiPatternById, antiPatternIds, type AntiPatternId, type Severity } from "@/content/anti-patterns";
import { team, type MemberId } from "@/content/team";
import type { DetectorSettings } from "@/lib/detector/settings";
import type { AnalysisResult, Finding } from "@/lib/detector/types";
import { rules } from "@/lib/rules";

/** Points a finding takes off the score of 100. */
export const severityWeight: Record<Severity, number> = { high: 5, medium: 3, low: 1 };

export type Grade = "A" | "B" | "C" | "D" | "F";

/** Lowest score for each grade, best first. */
export const gradeFloors: [Grade, number][] = [
  ["A", 90],
  ["B", 80],
  ["C", 70],
  ["D", 60],
  ["F", 0],
];

/** 100 minus 5 per high, 3 per medium and 1 per low finding (never below 0). */
export function qualityScore(findings: Pick<Finding, "ruleId">[]): number {
  const penalty = findings.reduce((sum, finding) => sum + severityWeight[antiPatternById[finding.ruleId].severity], 0);
  return Math.max(0, 100 - penalty);
}

export function gradeFor(score: number): Grade {
  return gradeFloors.find(([, floor]) => score >= floor)?.[0] ?? "F";
}

export type QualitySummary = {
  score: number;
  grade: Grade;
  findings: number;
  bySeverity: Record<Severity, number>;
  byMember: Record<MemberId, number>;
  /** Every anti-pattern, with how often it was found (0 included). */
  byPattern: Record<AntiPatternId, number>;
  /** Findings that "Fix all" can fix (guess fixes are left out, like in the detector). */
  autoFixable: number;
  /** Findings with a step-by-step guide. */
  guided: number;
  checks: {
    /** Anti-patterns turned on in the settings. */
    enabled: number;
    /** Enabled checks that ran (React checks skip code without React). */
    ran: number;
    /** Checks that ran and found nothing. */
    passed: number;
  };
};

/** Scores, counts and percentages for one analysis. */
export function summarize(result: Extract<AnalysisResult, { ok: true }>, settings: DetectorSettings): QualitySummary {
  const bySeverity: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
  const byMember = Object.fromEntries(team.map((member) => [member.id, 0])) as Record<MemberId, number>;
  const byPattern = Object.fromEntries(antiPatternIds.map((id) => [id, 0])) as Record<AntiPatternId, number>;
  for (const finding of result.findings) {
    const pattern = antiPatternById[finding.ruleId];
    bySeverity[pattern.severity]++;
    byMember[pattern.owner]++;
    byPattern[finding.ruleId]++;
  }

  const enabled = rules.filter((rule) => !settings.disabled.includes(rule.id));
  const ran = enabled.filter((rule) => !rule.reactOnly || result.isReact);
  const found = new Set(result.findings.map((finding) => finding.ruleId));
  const score = qualityScore(result.findings);

  return {
    score,
    grade: gradeFor(score),
    findings: result.findings.length,
    bySeverity,
    byMember,
    byPattern,
    autoFixable: result.findings.filter((finding) => finding.fix && !finding.fix.guess).length,
    guided: result.findings.filter((finding) => finding.guide).length,
    checks: { enabled: enabled.length, ran: ran.length, passed: ran.filter((rule) => !found.has(rule.id)).length },
  };
}

/** A whole-number percentage (0 when there's nothing to divide by). */
export function percent(part: number, whole: number) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}
