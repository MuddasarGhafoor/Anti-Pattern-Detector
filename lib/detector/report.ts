import { antiPatternById, antiPatternIds, severityLabel } from "@/content/anti-patterns";
import { site } from "@/content/site";
import { memberById, team } from "@/content/team";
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
