"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardPaste,
  Download,
  FileCodeCorner,
  FolderOpen,
  HardDrive,
  Keyboard,
  ListChecks,
  Minus,
  Pencil,
  Printer,
  RotateCcw,
  Settings2,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Undo2,
  Upload,
  WandSparkles,
} from "lucide-react";
import { antiPatternById, antiPatternIds, severityLabel } from "@/content/anti-patterns";
import { memberById, team } from "@/content/team";
import { SeverityLabel } from "@/components/severity";
import { Button, buttonVariants } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  ChartCard,
  DataTable,
  Meter,
  PairedBars,
  SeverityStack,
  Timeline,
  severities,
  severityFill,
  type PairRow,
  type StackRow,
} from "@/components/report/charts";
import { fixedAutomatically, readSession, type ActivityEvent, type ActivitySession, type ShareSource } from "@/lib/activity";
import { analyze } from "@/lib/detector/analyze";
import { gradeFloors, percent, severityWeight, summarize, type QualitySummary } from "@/lib/detector/quality";
import { buildQualityReport } from "@/lib/detector/report";
import { normalizeSettings } from "@/lib/detector/settings";
import { readJSON, storageKeys } from "@/lib/storage";
import { cn } from "@/lib/utils";

type Saved = { code: string; fileName: string; settings: ReturnType<typeof normalizeSettings>; session: ActivitySession | null };

function loadSaved(): Saved {
  const saved = readJSON(storageKeys.code) as { code?: unknown; fileName?: unknown } | null;
  return {
    code: typeof saved?.code === "string" ? saved.code : "",
    fileName: typeof saved?.fileName === "string" && saved.fileName ? saved.fileName : "untitled.jsx",
    settings: normalizeSettings(readJSON(storageKeys.settings)),
    session: readSession(),
  };
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const timeOnly = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** "5 minutes ago", "yesterday". */
function ago(at: number) {
  const seconds = Math.round((at - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

const sourceText: Record<ShareSource, string> = {
  paste: "Pasted",
  upload: "Uploaded",
  example: "Opened from the examples",
  typed: "Typed in the editor",
  saved: "Saved in this browser",
  restored: "Brought back",
};

const eventIcon: Record<ActivityEvent["kind"], React.ComponentType<{ className?: string }>> = {
  shared: ClipboardPaste,
  edit: Pencil,
  fix: WandSparkles,
  "fix-all": WandSparkles,
  undo: Undo2,
  restore: RotateCcw,
  settings: Settings2,
};
const sourceIcon: Record<ShareSource, React.ComponentType<{ className?: string }>> = {
  paste: ClipboardPaste,
  upload: Upload,
  example: FolderOpen,
  typed: Keyboard,
  saved: HardDrive,
  restored: RotateCcw,
};

function plural(count: number, word: string, many = `${word}s`) {
  return `${count} ${count === 1 ? word : many}`;
}

/** "+3", "−2", "0". */
function signed(value: number) {
  return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "0";
}

function StatTile({ label, value, suffix, children }: { label: string; value: React.ReactNode; suffix?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-5 break-inside-avoid">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 flex items-baseline gap-1.5">
        <span className="text-4xl font-semibold tracking-tight">{value}</span>
        {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
      </p>
      {children && <div className="mt-2 text-xs text-pretty text-muted-foreground">{children}</div>}
    </div>
  );
}

function Trend({ change, better }: { change: number; better: "up" | "down" }) {
  const Icon = change === 0 ? Minus : change > 0 ? TrendingUp : TrendingDown;
  const good = change !== 0 && (better === "up" ? change > 0 : change < 0);
  return (
    <span className="inline-flex items-center gap-1 font-medium text-foreground">
      <Icon className="size-3.5" aria-hidden />
      {signed(change)}
      <span className="sr-only">{change === 0 ? "(no change)" : good ? "(better)" : "(worse)"}</span>
    </span>
  );
}

function EmptyReport() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-24 text-center">
      <div className="flex size-11 items-center justify-center rounded-full border bg-card">
        <FileCodeCorner className="size-5 text-muted-foreground" />
      </div>
      <h1 className="mt-4 text-xl font-semibold">No code to report on yet</h1>
      <p className="mt-2 text-sm text-pretty text-muted-foreground">
        Paste or upload code in the detector. The report then shows its quality score, what changed since you shared it, and
        when the automatic fixes ran.
      </p>
      <Link href="/detector" className={cn(buttonVariants(), "mt-6")}>
        Open the detector
        <ArrowRight data-icon="inline-end" />
      </Link>
    </div>
  );
}

/** The quality report for the code in the detector, built from what this browser saved. */
export function ReportView() {
  const [saved, setSaved] = useState(loadSaved);
  const [measure, setMeasure] = useState<"findings" | "score">("findings");

  // Stay in step with the detector when it's open in another tab.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith("apd-")) setSaved(loadSaved());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const { code, fileName, settings, session } = saved;
  const report = useMemo(() => {
    const now = analyze(code, { settings, fileName });
    const original = session ? analyze(session.original, { settings, fileName: session.fileName }) : null;
    return {
      now,
      summary: now.ok ? summarize(now, settings) : null,
      shared: original?.ok ? summarize(original, settings) : null,
    };
  }, [code, fileName, settings, session]);

  if (!code.trim()) return <EmptyReport />;

  const { now, summary, shared } = report;
  const autoFixed = session ? fixedAutomatically(session) : 0;
  const fixEvents = session ? session.events.filter((event) => event.kind === "fix" || event.kind === "fix-all").length : 0;
  const lastEvent = session?.events.at(-1);
  const formatTime = (at: number) => (session && new Date(at).toDateString() === new Date(session.sharedAt).toDateString() ? timeOnly.format(at) : dateTime.format(at));
  const SourceIcon = session ? sourceIcon[session.source] : null;

  function download() {
    if (!now.ok || !summary) return;
    const text = buildQualityReport({
      fileName,
      result: now,
      now: summary,
      shared,
      session,
      fixedAutomatically: autoFixed,
      formatTime: (at) => dateTime.format(at),
    });
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `quality-report-${fileName.replace(/\.[^.]+$/, "") || "code"}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-8">
      {/* Title, where the code came from, actions */}
      <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-xs text-muted-foreground">Code quality report</p>
          <h1 className="mt-3 truncate font-mono text-2xl font-semibold tracking-tight sm:text-3xl">{fileName}</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            {now.ok
              ? [
                  now.language === "typescript" ? "TypeScript" : "JavaScript",
                  now.isReact ? "React" : null,
                  plural(now.lineCount, "line"),
                  now.isReact ? plural(now.componentCount, "component") : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : plural(now.lineCount, "line")}
          </p>
          {session && SourceIcon ? (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
              <SourceIcon className="size-3.5" aria-hidden />
              <span>
                {sourceText[session.source]} {dateTime.format(session.sharedAt)}
              </span>
              {lastEvent && session.events.length > 1 && (
                <span>
                  · {plural(session.events.length - 1, "change")}, the last {ago(lastEvent.at)}
                </span>
              )}
            </p>
          ) : (
            <p className="mt-1.5 text-sm text-muted-foreground">
              The history starts the next time you paste, upload or open code in the detector.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Link href="/detector" className={cn(buttonVariants({ variant: "outline" }))}>
            Open in the detector
          </Link>
          <Button variant="outline" onClick={download} disabled={!now.ok}>
            <Download />
            Download (.md)
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer />
            Print
          </Button>
        </div>
      </header>

      {!now.ok || !summary ? (
        <div className="flex gap-3 rounded-xl border bg-card p-5 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-high" />
          <div>
            <p className="font-medium">The code has a syntax error on line {now.ok ? 1 : now.error.line}</p>
            <p className="mt-1 text-muted-foreground">
              Fix it in the detector and the report fills in again. {now.ok ? "" : `The parser says: ${now.error.message}.`}
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* The headline numbers */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatTile
              label="Quality score"
              value={summary.score}
              suffix={
                <>
                  / 100 <span className="ml-1 rounded-md border px-1.5 py-0.5 text-xs font-medium text-foreground">Grade {summary.grade}</span>
                </>
              }
            >
              {shared ? (
                <>
                  <Trend change={summary.score - shared.score} better="up" /> since it was shared ({shared.score}, grade {shared.grade})
                </>
              ) : (
                "Out of 100, from the findings and how serious they are."
              )}
            </StatTile>
            <StatTile label="Findings now" value={summary.findings}>
              {shared ? (
                <>
                  <Trend change={summary.findings - shared.findings} better="down" /> from {shared.findings} when shared
                  {shared.findings > summary.findings && `, ${percent(shared.findings - summary.findings, shared.findings)}% fewer`}
                </>
              ) : (
                `${summary.bySeverity.high} high, ${summary.bySeverity.medium} medium, ${summary.bySeverity.low} low`
              )}
            </StatTile>
            <StatTile label="Fixed automatically" value={autoFixed}>
              {!session
                ? "Counted from the next time you share code."
                : fixEvents === 0
                  ? "No automatic fixes yet. Use Fix or Fix all in the detector."
                  : `${plural(autoFixed, "finding")} in ${plural(fixEvents, "automatic fix", "automatic fixes")}${
                      shared?.findings ? `, ${percent(autoFixed, shared.findings)}% of the findings when shared` : ""
                    }`}
            </StatTile>
            <StatTile label="Checks passed" value={summary.checks.passed} suffix={`of ${summary.checks.ran}`}>
              {percent(summary.checks.passed, summary.checks.ran)}% of the checks that ran found nothing
              {summary.checks.ran < summary.checks.enabled && `; ${summary.checks.enabled - summary.checks.ran} React checks skipped (no React here)`}
              {summary.checks.enabled < antiPatternIds.length && `; ${antiPatternIds.length - summary.checks.enabled} turned off in settings`}
            </StatTile>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SeverityCard summary={summary} shared={shared} />
            <TimelineCard session={session} measure={measure} onMeasureChange={setMeasure} formatTime={formatTime} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <MemberCard summary={summary} shared={shared} />
            <CoverageCard summary={summary} shared={shared} autoFixed={autoFixed} />
          </div>

          <PatternCard summary={summary} shared={shared} />
        </>
      )}

      {session && <ActivityTable session={session} formatTime={formatTime} />}

      {now.ok && now.findings.length > 0 && (
        <section aria-labelledby="findings-now" className="rounded-xl border bg-card break-inside-avoid">
          <div className="border-b px-5 py-4">
            <h2 id="findings-now" className="text-sm font-semibold">
              Findings now
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">Everything the detector finds in the code at the moment.</p>
          </div>
          <div className="p-5">
            <DataTable
              head={["Line", "Anti-pattern", "Member", "Severity", "How to fix"]}
              numeric={[0]}
              rows={now.findings.map((finding) => {
                const pattern = antiPatternById[finding.ruleId];
                return [
                  finding.line,
                  <Link key="pattern" href={`/anti-patterns/${pattern.id}`} className="font-medium hover:underline">
                    {pattern.name}
                  </Link>,
                  memberById[pattern.owner].name,
                  <SeverityLabel key="severity" severity={pattern.severity} />,
                  finding.fix ? (
                    <span key="how" className="inline-flex items-center gap-1.5">
                      <WandSparkles className="size-3.5 text-muted-foreground" /> Auto-fix
                    </span>
                  ) : finding.guide ? (
                    <span key="how" className="inline-flex items-center gap-1.5">
                      <ListChecks className="size-3.5 text-muted-foreground" /> Guide
                    </span>
                  ) : (
                    "By hand"
                  ),
                ];
              })}
            />
          </div>
        </section>
      )}

      <section aria-labelledby="score-help" className="rounded-xl border border-dashed p-5 text-sm break-inside-avoid">
        <h2 id="score-help" className="font-semibold">
          How the score works
        </h2>
        <p className="mt-1.5 max-w-3xl text-pretty text-muted-foreground">
          The score starts at 100. Each high finding takes off {severityWeight.high} points, each medium {severityWeight.medium} and each
          low {severityWeight.low} (it never goes below 0). Grades: {gradeFloors.slice(0, -1).map(([grade, floor]) => `${grade} from ${floor}`).join(", ")}, F below. The
          numbers for when the code was shared use your current settings, so both sides are counted the same way. Everything here comes
          from this browser; nothing is uploaded.
        </p>
      </section>
    </div>
  );
}

type Compare = { summary: QualitySummary; shared: QualitySummary | null };

function SeverityCard({ summary, shared }: Compare) {
  const rows: StackRow[] = [...(shared ? [{ label: "When shared", counts: shared.bySeverity }] : []), { label: "Now", counts: summary.bySeverity }];
  return (
    <ChartCard
      title="Findings by severity"
      description="High: likely bugs. Medium: hurts maintenance. Low: style and readability."
      table={
        <DataTable
          head={shared ? ["Severity", "When shared", "Now", "Change"] : ["Severity", "Now"]}
          numeric={shared ? [1, 2, 3] : [1]}
          rows={severities.map((severity) =>
            shared
              ? [severityLabel[severity], shared.bySeverity[severity], summary.bySeverity[severity], signed(summary.bySeverity[severity] - shared.bySeverity[severity])]
              : [severityLabel[severity], summary.bySeverity[severity]],
          )}
        />
      }
    >
      <SeverityStack rows={rows} />
      <dl className="mt-5 grid grid-cols-3 gap-3 border-t pt-4">
        {severities.map((severity) => {
          const now = summary.bySeverity[severity];
          const before = shared?.bySeverity[severity];
          return (
            <div key={severity} className="min-w-0">
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span aria-hidden className={cn("size-2 shrink-0 rounded-[2px]", severityFill[severity])} />
                {severityLabel[severity]}
              </dt>
              <dd className="mt-1 text-sm font-medium">
                {before === undefined ? (
                  now
                ) : (
                  <>
                    <span aria-hidden>
                      {before} → {now}
                    </span>
                    <span className="sr-only">
                      {before} when shared, {now} now
                    </span>
                  </>
                )}
              </dd>
              <dd className="text-xs text-pretty text-muted-foreground">{severityChange(now, before, summary.findings)}</dd>
            </div>
          );
        })}
      </dl>
    </ChartCard>
  );
}

/** "50% fewer", "All fixed", "2 more" against the shared code, or the share of today's findings without it. */
function severityChange(now: number, before: number | undefined, total: number) {
  if (before === undefined) return total ? `${percent(now, total)}% of the findings` : "None";
  if (before === 0 && now === 0) return "None";
  if (now === 0) return "All fixed";
  if (now < before) return `${percent(before - now, before)}% fewer`;
  if (now > before) return `${now - before} more`;
  return "No change";
}

function TimelineCard({
  session,
  measure,
  onMeasureChange,
  formatTime,
}: {
  session: ActivitySession | null;
  measure: "findings" | "score";
  onMeasureChange: (measure: "findings" | "score") => void;
  formatTime: (at: number) => string;
}) {
  const events = session?.events ?? [];
  const points = events.map((event) => ({
    at: event.at,
    label: event.label,
    auto: event.kind === "fix" || event.kind === "fix-all",
    value: measure === "score" ? event.score : event.findings,
  }));
  return (
    <ChartCard
      title={measure === "score" ? "Score over time" : "Findings over time"}
      description="Each point is one change in the detector, oldest on the left."
      controls={
        <ToggleGroup
          value={[measure]}
          onValueChange={(value) => value[0] && onMeasureChange(value[0] as "findings" | "score")}
          variant="outline"
          size="sm"
          spacing={0}
          aria-label="Measure"
        >
          <ToggleGroupItem value="findings">Findings</ToggleGroupItem>
          <ToggleGroupItem value="score">Score</ToggleGroupItem>
        </ToggleGroup>
      }
      table={
        <DataTable
          head={["Time", "What happened", "Findings", "Score"]}
          numeric={[2, 3]}
          rows={events.map((event) => [formatTime(event.at), event.label, event.findings ?? "–", event.score ?? "–"])}
        />
      }
    >
      {events.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted-foreground">The history starts the next time you share code in the detector.</p>
      ) : (
        <>
          <Timeline points={points} measure={measure} formatTime={formatTime} />
          {events.length === 1 && (
            <p className="mt-2 text-xs text-muted-foreground">Fix or edit the code in the detector and the line grows with each change.</p>
          )}
        </>
      )}
    </ChartCard>
  );
}

function MemberCard({ summary, shared }: Compare) {
  const rows: PairRow[] = team.map((member) => ({
    id: member.id,
    label: member.name,
    before: shared ? shared.byMember[member.id] : null,
    after: summary.byMember[member.id],
  }));
  return (
    <ChartCard
      title="Findings by member"
      description="Each member owns five anti-patterns."
      table={
        <DataTable
          head={shared ? ["Member", "Focus", "When shared", "Now"] : ["Member", "Focus", "Now"]}
          numeric={shared ? [2, 3] : [2]}
          rows={team.map((member) =>
            shared
              ? [member.name, member.focus, shared.byMember[member.id], summary.byMember[member.id]]
              : [member.name, member.focus, summary.byMember[member.id]],
          )}
        />
      }
    >
      <PairedBars rows={rows} />
    </ChartCard>
  );
}

function CoverageCard({ summary, shared, autoFixed }: Compare & { autoFixed: number }) {
  const removed = shared ? Math.max(0, shared.findings - summary.findings) : 0;
  // Edits can also add findings, so the automatic fixes may have removed more than the net change.
  const how =
    autoFixed > removed
      ? `${autoFixed} fixed automatically, ${autoFixed - removed} added back by later edits`
      : `${autoFixed} automatically, ${removed - autoFixed} by hand or by editing`;
  const meters = [
    ...(shared
      ? [
          {
            label: "Fixed since it was shared",
            value: removed,
            total: shared.findings,
            detail: shared.findings ? `${removed} of ${shared.findings}: ${how}` : "There were no findings to fix.",
          },
        ]
      : []),
    {
      label: "Can be fixed automatically now",
      value: summary.autoFixable,
      total: summary.findings,
      detail: summary.findings ? `${summary.autoFixable} of ${summary.findings} findings: use Fix all in the detector` : "No findings left.",
    },
    {
      label: "Have a step-by-step guide",
      value: summary.guided,
      total: summary.findings,
      detail: summary.findings ? `${summary.guided} of ${summary.findings} findings need a decision from you` : "No findings left.",
    },
    {
      label: "Checks passed",
      value: summary.checks.passed,
      total: summary.checks.ran,
      detail: `${summary.checks.passed} of ${summary.checks.ran} checks found nothing`,
    },
  ];
  return (
    <ChartCard
      title="Progress"
      description="How much is fixed, and how the rest can be fixed."
      table={
        <DataTable
          head={["Measure", "Count", "Out of", "Percent"]}
          numeric={[1, 2, 3]}
          rows={meters.map((meter) => [meter.label, meter.value, meter.total, meter.total ? `${percent(meter.value, meter.total)}%` : "–"])}
        />
      }
    >
      <div className="space-y-5">
        {meters.map((meter) => (
          <Meter key={meter.label} {...meter} />
        ))}
      </div>
    </ChartCard>
  );
}

function PatternCard({ summary, shared }: Compare) {
  const ids = antiPatternIds
    .filter((id) => summary.byPattern[id] > 0 || (shared?.byPattern[id] ?? 0) > 0)
    .sort((a, b) => (shared?.byPattern[b] ?? 0) + summary.byPattern[b] - ((shared?.byPattern[a] ?? 0) + summary.byPattern[a]));
  const rows: PairRow[] = ids.map((id) => ({
    id,
    label: antiPatternById[id].name,
    before: shared ? shared.byPattern[id] : null,
    after: summary.byPattern[id],
  }));
  return (
    <ChartCard
      title="Findings by anti-pattern"
      description="Only the anti-patterns found in this code, most common first."
      table={
        <DataTable
          head={shared ? ["Anti-pattern", "Member", "Severity", "When shared", "Now"] : ["Anti-pattern", "Member", "Severity", "Now"]}
          numeric={shared ? [3, 4] : [3]}
          rows={ids.map((id) => {
            const pattern = antiPatternById[id];
            const name = (
              <Link key="name" href={`/anti-patterns/${id}`} className="font-medium hover:underline">
                {pattern.name}
              </Link>
            );
            const member = memberById[pattern.owner].name;
            const severity = <SeverityLabel key="severity" severity={pattern.severity} />;
            return shared ? [name, member, severity, shared.byPattern[id], summary.byPattern[id]] : [name, member, severity, summary.byPattern[id]];
          })}
        />
      }
    >
      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No anti-patterns found, now or when the code was shared.</p>
      ) : (
        <PairedBars rows={rows} />
      )}
    </ChartCard>
  );
}

function ActivityTable({ session, formatTime }: { session: ActivitySession; formatTime: (at: number) => string }) {
  const events = [...session.events].reverse();
  return (
    <section aria-labelledby="activity-title" className="rounded-xl border bg-card break-inside-avoid">
      <div className="border-b px-5 py-4">
        <h2 id="activity-title" className="text-sm font-semibold">
          Activity
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          When the code was shared, edited and fixed, newest first. Edits close together count as one.
        </p>
      </div>
      <div className="p-5">
        <DataTable
          head={["Time", "What happened", "Findings", "Change", "Score"]}
          numeric={[2, 3, 4]}
          rows={events.map((event, index) => {
            const previous = events[index + 1];
            const Icon = event.kind === "shared" ? sourceIcon[session.source] : eventIcon[event.kind];
            const change = previous && previous.findings !== null && event.findings !== null ? signed(event.findings - previous.findings) : "–";
            return [
              <span key="time" className="whitespace-nowrap text-muted-foreground">
                {formatTime(event.at)}
              </span>,
              <span key="what" className="inline-flex items-center gap-2">
                <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                {event.label}
              </span>,
              event.findings ?? "–",
              change,
              event.score ?? "–",
            ];
          })}
        />
      </div>
    </section>
  );
}
