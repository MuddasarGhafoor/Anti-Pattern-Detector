"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  ChartColumn,
  CircleCheck,
  ClipboardCopy,
  FileCodeCorner,
  Info,
  ListChecks,
  LoaderCircle,
  TriangleAlert,
  WandSparkles,
} from "lucide-react";
import { antiPatternById, antiPatternIds, antiPatterns, type Severity } from "@/content/anti-patterns";
import { team, type MemberId } from "@/content/team";
import { InlineCode } from "@/components/inline-code";
import { SeverityDot, SeverityLabel } from "@/components/severity";
import { Button, buttonVariants } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DetectorSettings } from "@/lib/detector/settings";
import type { AnalysisResult, Finding, ParseError } from "@/lib/detector/types";
import { cn } from "@/lib/utils";

export type MemberFilter = "all" | MemberId;

type ResultsPanelProps = {
  result: AnalysisResult | null;
  settings: DetectorSettings;
  /** The code changed and is being checked again. */
  checking: boolean;
  filter: MemberFilter;
  onFilterChange: (filter: MemberFilter) => void;
  /** Key of the finding whose fix is running, or "all". */
  pending: string | null;
  onReveal: (finding: Finding) => void;
  onFix: (finding: Finding) => void;
  onOpenGuide: (finding: Finding) => void;
  onFixAll: () => void;
  onCopyReport: () => void;
  onShowError: (error: ParseError) => void;
  onLoadExample: () => void;
};

function lineLabel(finding: Finding) {
  return finding.line === finding.endLine ? `L${finding.line}` : `L${finding.line}–${finding.endLine}`;
}

function EmptyState({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div className="flex size-11 items-center justify-center rounded-full border bg-card">{icon}</div>
      <h3 className="mt-4 text-sm font-medium">{title}</h3>
      <div className="mt-1.5 max-w-xs text-sm text-pretty text-muted-foreground">{children}</div>
    </div>
  );
}

function FindingRow({
  finding,
  pending,
  onReveal,
  onFix,
  onOpenGuide,
}: {
  finding: Finding;
  pending: string | null;
  onReveal: (finding: Finding) => void;
  onFix: (finding: Finding) => void;
  onOpenGuide: (finding: Finding) => void;
}) {
  const fix = finding.fix;
  const running = pending === finding.key || pending === "all";
  return (
    <li className="px-3 py-2.5">
      <button
        type="button"
        onClick={() => onReveal(finding)}
        className="flex w-full gap-3 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="w-14 shrink-0 pt-px font-mono text-xs text-muted-foreground">{lineLabel(finding)}</span>
        <span className="text-[13px] leading-relaxed text-pretty">
          <InlineCode text={finding.message} />
        </span>
      </button>
      {finding.guide && (
        <div className="mt-2 flex flex-wrap items-center gap-2 pl-[4.25rem]">
          <Button size="xs" variant="outline" onClick={() => onOpenGuide(finding)}>
            <ListChecks />
            Step-by-step guide
          </Button>
          <span className="text-xs text-muted-foreground">{finding.guide.steps.length} steps</span>
        </div>
      )}
      {fix && (
        <div className="mt-2 flex flex-wrap items-center gap-2 pl-[4.25rem]">
          <Button size="xs" variant="outline" disabled={pending !== null} onClick={() => onFix(finding)}>
            {running ? <LoaderCircle className="animate-spin" /> : <WandSparkles />}
            <span className="max-w-56 truncate">
              <InlineCode text={fix.label} className="bg-transparent px-0" />
            </span>
          </Button>
          {fix.guess && <span className="text-xs text-muted-foreground">Suggestion, not in Fix all</span>}
          {fix.caution && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="About this fix"
                    className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                  />
                }
              >
                <Info className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent className="max-w-64">
                <InlineCode text={fix.caution} className="bg-background/15 text-background" />
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      )}
    </li>
  );
}

/** Findings grouped by member and anti-pattern, with fixes, filters and a copyable report. */
export function ResultsPanel({
  result,
  settings,
  checking,
  filter,
  onFilterChange,
  pending,
  onReveal,
  onFix,
  onOpenGuide,
  onFixAll,
  onCopyReport,
  onShowError,
  onLoadExample,
}: ResultsPanelProps) {
  const findings = result?.ok ? result.findings : [];
  const severityCounts: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
  const memberCounts = new Map<MemberId, number>();
  for (const finding of findings) {
    const pattern = antiPatternById[finding.ruleId];
    severityCounts[pattern.severity]++;
    memberCounts.set(pattern.owner, (memberCounts.get(pattern.owner) ?? 0) + 1);
  }
  const fixable = findings.filter((finding) => finding.fix && !finding.fix.guess).length;
  const visible = filter === "all" ? findings : findings.filter((finding) => antiPatternById[finding.ruleId].owner === filter);
  const enabledCount = antiPatternIds.length - settings.disabled.length;
  const skippedReact =
    result?.ok && !result.isReact
      ? antiPatterns.filter((pattern) => pattern.category === "React" && pattern.id !== "large-file").length
      : 0;

  return (
    <section aria-labelledby="results-title" className="flex min-h-0 flex-col">
      <div className="shrink-0 space-y-3 border-b p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <h2 id="results-title" tabIndex={-1} className="text-sm font-semibold outline-none">
              Findings
            </h2>
            {result?.ok && <span className="font-mono text-sm text-muted-foreground">{findings.length}</span>}
            {checking && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" aria-live="polite">
                <LoaderCircle className="size-3 animate-spin" />
                Checking
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger
                render={<Link href="/report" aria-label="Quality report" className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }))} />}
              >
                <ChartColumn />
              </TooltipTrigger>
              <TooltipContent>Open the quality report</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="ghost" size="icon-sm" aria-label="Copy report" disabled={!result} onClick={onCopyReport} />}
              >
                <ClipboardCopy />
              </TooltipTrigger>
              <TooltipContent>Copy a Markdown report</TooltipContent>
            </Tooltip>
            <Button size="sm" disabled={fixable === 0 || pending !== null} onClick={onFixAll}>
              {pending === "all" ? <LoaderCircle className="animate-spin" /> : <WandSparkles />}
              Fix all{fixable > 0 && <span className="font-mono">{fixable}</span>}
            </Button>
          </div>
        </div>

        {findings.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {(["high", "medium", "low"] as const).map((severity) => (
                <span key={severity} className="inline-flex items-center gap-1.5">
                  <SeverityDot severity={severity} />
                  <span className="font-mono text-foreground">{severityCounts[severity]}</span> {severity}
                </span>
              ))}
            </div>
            <ToggleGroup
              value={[filter]}
              onValueChange={(value) => onFilterChange((value[0] as MemberFilter | undefined) ?? "all")}
              variant="outline"
              size="sm"
              spacing={0}
              aria-label="Filter by member"
              className="w-full"
            >
              <ToggleGroupItem value="all" className="flex-1 gap-1.5">
                All <span className="font-mono text-muted-foreground">{findings.length}</span>
              </ToggleGroupItem>
              {team.map((member) => (
                <Tooltip key={member.id}>
                  <TooltipTrigger
                    render={<ToggleGroupItem value={member.id} aria-label={member.name} className="flex-1 gap-1.5" />}
                  >
                    {member.initials}
                    <span className="font-mono text-muted-foreground">{memberCounts.get(member.id) ?? 0}</span>
                  </TooltipTrigger>
                  <TooltipContent>{member.name}</TooltipContent>
                </Tooltip>
              ))}
            </ToggleGroup>
          </>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!result ? (
          <EmptyState icon={<FileCodeCorner className="size-5 text-muted-foreground" />} title="Nothing to check yet">
            <p>Paste JavaScript or React code into the editor, drop a file on it, or start with an example.</p>
            <Button variant="outline" size="sm" className="mt-4" onClick={onLoadExample}>
              Load an example
            </Button>
          </EmptyState>
        ) : !result.ok ? (
          <EmptyState icon={<TriangleAlert className="size-5 text-high" />} title="This code doesn't parse">
            <p className="font-mono text-xs break-words">{result.error.message}</p>
            <p className="mt-2">
              Line {result.error.line}, column {result.error.column + 1}. Fix the syntax error and the checks run again.
            </p>
            <Button variant="outline" size="sm" className="mt-4" onClick={() => onShowError(result.error)}>
              Show the error
            </Button>
          </EmptyState>
        ) : findings.length === 0 ? (
          <EmptyState icon={<CircleCheck className="size-5 text-primary" />} title="No anti-patterns found">
            <p>
              All {enabledCount} enabled checks passed.
              {skippedReact > 0 && ` The ${skippedReact} React-only checks were skipped because this code doesn't use React.`}
            </p>
          </EmptyState>
        ) : (
          <div className="space-y-6 p-4">
            {result.warnings.length > 0 && (
              <p className="flex gap-2 rounded-lg border border-medium/40 bg-medium/10 p-3 text-xs text-pretty">
                <TriangleAlert className="mt-px size-3.5 shrink-0 text-medium" />
                The parser recovered from {result.warnings.length} syntax{" "}
                {result.warnings.length === 1 ? "problem" : "problems"}, so some results may be missing.
              </p>
            )}
            {team.map((member) => {
              const groups = antiPatterns
                .filter((pattern) => pattern.owner === member.id)
                .map((pattern) => ({ pattern, items: visible.filter((finding) => finding.ruleId === pattern.id) }))
                .filter((group) => group.items.length > 0);
              if (groups.length === 0) return null;
              return (
                <div key={member.id} className="space-y-2">
                  <h3 className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                    <span>{member.name}</span>
                    <span className="font-mono">{member.focus}</span>
                  </h3>
                  {groups.map(({ pattern, items }) => (
                    <div key={pattern.id} className="overflow-hidden rounded-xl border bg-card">
                      <div className="flex items-center justify-between gap-3 border-b bg-muted/40 px-3 py-2">
                        <Link
                          href={`/anti-patterns/${pattern.id}`}
                          className="group inline-flex items-center gap-1 text-sm font-medium hover:underline"
                        >
                          {pattern.name}
                          <ArrowUpRight className="size-3.5 text-muted-foreground group-hover:text-foreground" />
                        </Link>
                        <span className="flex items-center gap-3">
                          <SeverityLabel severity={pattern.severity} />
                          <span className="font-mono text-xs text-muted-foreground">{items.length}</span>
                        </span>
                      </div>
                      <ul className="divide-y">
                        {items.map((finding) => (
                          <FindingRow
                            key={finding.key}
                            finding={finding}
                            pending={pending}
                            onReveal={onReveal}
                            onFix={onFix}
                            onOpenGuide={onOpenGuide}
                          />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              );
            })}
            {visible.length === 0 && (
              <p className="py-10 text-center text-sm text-muted-foreground">No findings for this member.</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
