import { antiPatternById, antiPatternIds, severityLabel } from "@/content/anti-patterns";
import { site } from "@/content/site";
import { memberById, team } from "@/content/team";
import type { ActivitySession } from "@/lib/activity";
import type { QualitySummary } from "@/lib/detector/quality";
import type { AnalysisResult } from "@/lib/detector/types";

/** Strips the backticks used for inline code in finding messages. */
export function plainMessage(message: string) {
  return message.replace(/`/g, "");
}

/** A Markdown summary of one analysis, for pasting into an assignment report or an issue. */
export function buildReport(fileName: string, result: AnalysisResult): string {
  const title = `# Anti-pattern report: ${fileName || "untitled"}`;
  if (!result.ok) {
    return [
      title,
      "",
      `The code could not be parsed: ${result.error.message} (line ${result.error.line}, column ${result.error.column}).`,
      "",
    ].join("\n");
  }

  const bySeverity = { high: 0, medium: 0, low: 0 };
  for (const finding of result.findings) bySeverity[antiPatternById[finding.ruleId].severity]++;
  const fixable = result.findings.filter((finding) => finding.fix).length;

  const lines = [
    title,
    "",
    `Checked with ${site.name} (${antiPatternIds.length} anti-patterns, ${site.course}).`,
    "",
    `- Language: ${result.language === "typescript" ? "TypeScript" : "JavaScript"}${result.isReact ? " (React)" : ""}`,
    `- Lines: ${result.lineCount}`,
    `- Findings: ${result.findings.length} (high ${bySeverity.high}, medium ${bySeverity.medium}, low ${bySeverity.low})`,
    `- Automatically fixable: ${fixable}`,
  ];

  if (result.findings.length === 0) {
    lines.push("", "No anti-patterns found.", "");
    return lines.join("\n");
  }

  for (const member of team) {
    const ids = antiPatternIds.filter((id) => antiPatternById[id].owner === member.id);
    const groups = ids
      .map((id) => ({ pattern: antiPatternById[id], findings: result.findings.filter((finding) => finding.ruleId === id) }))
      .filter((group) => group.findings.length > 0);
    if (groups.length === 0) continue;

    lines.push("", `## ${memberById[member.id].name}`);
    for (const { pattern, findings } of groups) {
      lines.push("", `### ${pattern.name} (${severityLabel[pattern.severity].toLowerCase()}, ${findings.length})`, "");
      for (const finding of findings) {
        const where = finding.line === finding.endLine ? `Line ${finding.line}` : `Lines ${finding.line}-${finding.endLine}`;
        const fix = finding.fix ? ` Auto-fix: ${plainMessage(finding.fix.label)}.` : "";
        lines.push(`- ${where}: ${plainMessage(finding.message)}${fix}`);
      }
    }
  }
  lines.push("");
  return lines.join("\n");
}

type QualityReportInput = {
  fileName: string;
  result: Extract<AnalysisResult, { ok: true }>;
  now: QualitySummary;
  /** The code as it was shared (null when there's no history). */
  shared: QualitySummary | null;
  session: ActivitySession | null;
  fixedAutomatically: number;
  /** Local date and time, e.g. "21 Dec 2026, 5:31 AM". */
  formatTime: (at: number) => string;
};

const sourceText: Record<ActivitySession["source"], string> = {
  paste: "pasted",
  upload: "uploaded",
  example: "opened from the examples",
  typed: "typed in the editor",
  saved: "saved in this browser",
  restored: "brought back",
};

/** The report page as Markdown: score, before and after, charts as tables, history and findings. */
export function buildQualityReport({ fileName, result, now, shared, session, fixedAutomatically, formatTime }: QualityReportInput): string {
  const row = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
  const both = (pick: (summary: QualitySummary) => string | number) => (shared ? [pick(shared), pick(now)] : [pick(now)]);
  const head = shared ? ["", "When shared", "Now"] : ["", "Now"];
  const lines = [
    `# Code quality report: ${fileName || "untitled"}`,
    "",
    `Made with ${site.name} (${site.course}) on ${formatTime(Date.now())}.`,
    "",
    "## Summary",
    "",
    row(head),
    row(head.map(() => "---")),
    row(["Quality score", ...both((summary) => `${summary.score} (${summary.grade})`)]),
    row(["Findings", ...both((summary) => summary.findings)]),
    row(["High / medium / low", ...both((summary) => `${summary.bySeverity.high} / ${summary.bySeverity.medium} / ${summary.bySeverity.low}`)]),
    row(["Checks passed", ...both((summary) => `${summary.checks.passed} of ${summary.checks.ran}`)]),
    "",
    `- Language: ${result.language === "typescript" ? "TypeScript" : "JavaScript"}${result.isReact ? " (React)" : ""}, ${result.lineCount} lines`,
  ];
  if (session) {
    const fixes = session.events.filter((event) => event.kind === "fix" || event.kind === "fix-all").length;
    lines.push(
      `- Shared: ${formatTime(session.sharedAt)} (${sourceText[session.source]})`,
      `- Fixed automatically: ${fixedAutomatically} ${fixedAutomatically === 1 ? "finding" : "findings"} in ${fixes} ${fixes === 1 ? "fix" : "fixes"}`,
    );
  }
  lines.push(
    `- Can be fixed automatically now: ${now.autoFixable}; with a step-by-step guide: ${now.guided}`,
    "",
    "## By member",
    "",
    row(["Member", ...head.slice(1)]),
    row(["---", ...head.slice(1).map(() => "---")]),
    ...team.map((member) => row([member.name, ...both((summary) => summary.byMember[member.id])])),
  );

  const found = antiPatternIds.filter((id) => now.byPattern[id] > 0 || (shared?.byPattern[id] ?? 0) > 0);
  if (found.length) {
    lines.push(
      "",
      "## By anti-pattern",
      "",
      row(["Anti-pattern", "Member", ...head.slice(1)]),
      row(["---", "---", ...head.slice(1).map(() => "---")]),
      ...found.map((id) => row([antiPatternById[id].name, memberById[antiPatternById[id].owner].name, ...both((summary) => summary.byPattern[id])])),
    );
  }

  if (session) {
    lines.push("", "## Activity", "", row(["Time", "What happened", "Findings", "Score"]), row(["---", "---", "---", "---"]));
    for (const event of session.events) {
      lines.push(row([formatTime(event.at), event.label, event.findings ?? "–", event.score ?? "–"]));
    }
  }

  lines.push("", "## Findings now", "");
  if (result.findings.length === 0) {
    lines.push("No anti-patterns found.");
  } else {
    lines.push(row(["Line", "Anti-pattern", "Severity", "Finding", "How to fix"]), row(["---", "---", "---", "---", "---"]));
    for (const finding of result.findings) {
      const pattern = antiPatternById[finding.ruleId];
      const how = finding.fix ? `Auto-fix: ${plainMessage(finding.fix.label)}` : finding.guide ? `Guide (${finding.guide.steps.length} steps)` : "By hand";
      lines.push(row([finding.line, pattern.name, severityLabel[pattern.severity], plainMessage(finding.message).replace(/\|/g, "\\|"), how]));
    }
  }
  lines.push(
    "",
    "Score: 100, minus 5 for each high, 3 for each medium and 1 for each low finding. A from 90, B from 80, C from 70, D from 60, F below.",
    "",
  );
  return lines.join("\n");
}
