"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChartColumn, Table2 } from "lucide-react";
import { severityLabel, type Severity } from "@/content/anti-patterns";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { percent } from "@/lib/detector/quality";
import { canFix } from "@/lib/edition";
import { cn } from "@/lib/utils";

/*
 * Charts for the report page, drawn with plain HTML and SVG. They follow one set of rules:
 * thin bars with a rounded end, 2px lines, a legend when there are two series or marker shapes,
 * text in text colors (never in a series color), a tooltip on hover and keyboard focus, and a
 * table view of the same numbers in every card.
 */

export const severities: Severity[] = ["high", "medium", "low"];
export const severityFill: Record<Severity, string> = { high: "bg-high", medium: "bg-medium", low: "bg-low" };

/** The width of an element, kept up to date (SVG charts draw at their real size, so text stays sharp). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A report card with a title, a short description and a switch between the chart and a table. */
export function ChartCard({
  title,
  description,
  table,
  controls,
  children,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  /** The same numbers as a table. */
  table: React.ReactNode;
  /** Extra controls next to the chart/table switch. */
  controls?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const [mode, setMode] = useState<"chart" | "table">("chart");
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className={cn("flex min-w-0 flex-col rounded-xl border bg-card break-inside-avoid", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
        <div className="min-w-0 flex-1 basis-48">
          <h2 id={`${id}-title`} className="text-sm font-semibold">
            {title}
          </h2>
          {description && <p className="mt-1 text-xs text-pretty text-muted-foreground">{description}</p>}
        </div>
        <div className="flex items-center gap-2 print:hidden">
          {controls}
          <ToggleGroup
            value={[mode]}
            onValueChange={(value) => value[0] && setMode(value[0] as "chart" | "table")}
            variant="outline"
            size="sm"
            spacing={0}
            aria-label={`Show ${title.toLowerCase()} as`}
          >
            <ToggleGroupItem value="chart" aria-label="Chart">
              <ChartColumn />
            </ToggleGroupItem>
            <ToggleGroupItem value="table" aria-label="Table">
              <Table2 />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>
      <div className="flex-1 p-5">{mode === "chart" ? children : table}</div>
    </section>
  );
}

type LegendItem = { label: string; swatch: string; shape?: "square" | "circle" | "diamond" };

export function Legend({ items, className }: { items: LegendItem[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              "shrink-0",
              item.swatch,
              item.shape === "circle" ? "size-2.5 rounded-full" : item.shape === "diamond" ? "size-2 rotate-45" : "size-2.5 rounded-[2px]",
            )}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** A table for a card's table view: small, with numbers lined up in columns. */
export function DataTable({ head, rows, numeric = [] }: { head: string[]; rows: React.ReactNode[][]; numeric?: number[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b text-muted-foreground">
            {head.map((cell, index) => (
              <th key={cell} scope="col" className={cn("py-2 pr-4 font-medium last:pr-0", numeric.includes(index) && "text-right")}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, index) => (
                <td key={index} className={cn("py-2 pr-4 align-top last:pr-0", numeric.includes(index) && "text-right tabular-nums")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type StackRow = { label: string; counts: Record<Severity, number> };

/** One stacked bar per row (when shared, now): high, medium and low findings, on the same scale. */
export function SeverityStack({ rows }: { rows: StackRow[] }) {
  const totals = rows.map((row) => severities.reduce((sum, severity) => sum + row.counts[severity], 0));
  const max = Math.max(1, ...totals);
  return (
    <div className="space-y-5">
      <Legend items={severities.map((severity) => ({ label: severityLabel[severity], swatch: severityFill[severity] }))} />
      <div className="space-y-4">
        {rows.map((row, index) => {
          const total = totals[index];
          const shown = severities.filter((severity) => row.counts[severity] > 0);
          const summary = severities.map((severity) => `${row.counts[severity]} ${severity}`).join(" · ");
          return (
            <Tooltip key={row.label}>
              <TooltipTrigger
                render={
                  <div
                    tabIndex={0}
                    aria-label={`${row.label}: ${total} ${total === 1 ? "finding" : "findings"}, ${summary}`}
                    className="block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                }
              >
                <span className="flex items-baseline justify-between gap-3 text-xs">
                  <span className="font-medium">{row.label}</span>
                  <span className="text-muted-foreground">{summary}</span>
                </span>
                <span className="mt-1.5 flex items-center gap-3">
                  <span className="flex h-5 min-w-0 flex-1">
                    {total > 0 ? (
                      <span className="flex h-full gap-0.5" style={{ width: `${(total / max) * 100}%` }}>
                        {shown.map((severity, position) => (
                          <span
                            key={severity}
                            className={cn("h-full min-w-0.5", severityFill[severity], position === shown.length - 1 && "rounded-r-[4px]")}
                            style={{ flexGrow: row.counts[severity], flexBasis: 0 }}
                          />
                        ))}
                      </span>
                    ) : (
                      <span className="self-center text-xs text-muted-foreground">No findings</span>
                    )}
                  </span>
                  <span className="w-8 shrink-0 text-right text-sm font-medium">{total}</span>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {row.label}: {summary}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}

export type PairRow = { id: string; label: string; before: number | null; after: number };

function Bar({ value, max, className }: { value: number; max: number; className: string }) {
  return (
    <span className="flex h-2.5 items-center gap-2">
      <span
        className={cn("h-full shrink-0 rounded-r-[4px]", className)}
        style={{ width: value > 0 ? `max(2px, calc((100% - 2.5rem) * ${value / max}))` : 0 }}
      />
      <span className="text-[11px] leading-none text-muted-foreground">{value}</span>
    </span>
  );
}

/** Two bars per row: when the code was shared (lighter) and now (darker), on one scale. */
export function PairedBars({ rows, beforeLabel = "When shared", afterLabel = "Now" }: { rows: PairRow[]; beforeLabel?: string; afterLabel?: string }) {
  const withBefore = rows.some((row) => row.before !== null);
  const max = Math.max(1, ...rows.flatMap((row) => [row.before ?? 0, row.after]));
  return (
    <div className="space-y-4">
      <Legend
        items={[
          ...(withBefore ? [{ label: beforeLabel, swatch: "bg-chart-3" }] : []),
          { label: afterLabel, swatch: "bg-primary" },
        ]}
      />
      <ul className="space-y-2.5">
        {rows.map((row) => {
          const text = withBefore && row.before !== null ? `${row.before} ${beforeLabel.toLowerCase()}, ${row.after} ${afterLabel.toLowerCase()}` : `${row.after}`;
          return (
            <li key={row.id}>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <div
                      tabIndex={0}
                      aria-label={`${row.label}: ${text}`}
                      className="grid grid-cols-[minmax(0,8.5rem)_1fr] items-center gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:grid-cols-[minmax(0,11rem)_1fr]"
                    />
                  }
                >
                  <span className="truncate text-xs">{row.label}</span>
                  <span className="flex flex-col gap-0.5">
                    {withBefore && row.before !== null && <Bar value={row.before} max={max} className="bg-chart-3" />}
                    <Bar value={row.after} max={max} className="bg-primary" />
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {row.label}: {text}
                </TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A labelled meter: how much of a whole, as a thin bar and a percentage. */
export function Meter({ label, value, total, detail }: { label: string; value: number; total: number; detail?: string }) {
  const share = percent(value, total);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="font-medium">{total > 0 ? `${share}%` : "–"}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.max(total, 1)}
        aria-valuenow={value}
        aria-valuetext={total > 0 ? `${value} of ${total}, ${share}%` : "Nothing to count"}
        className="mt-2 h-2 overflow-hidden rounded-full bg-primary/15"
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
      </div>
      {detail && <p className="mt-1.5 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

export type TimelinePoint = { at: number; label: string; /** An automatic fix (drawn as a diamond). */ auto: boolean; value: number | null };

/** Round numbers for the value axis: 0 up to a "nice" maximum in at most four steps. */
function niceScale(largest: number) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((candidate) => Math.ceil(largest / candidate) <= 4) ?? 1000;
  const max = Math.max(step, Math.ceil(largest / step) * step);
  const ticks: number[] = [];
  for (let tick = 0; tick <= max; tick += step) ticks.push(tick);
  return { max, ticks };
}

/**
 * A line chart of one measure (findings or score) over the changes in the detector. Each change
 * is one step on the x axis, so a burst of fixes doesn't squash into one spot. Hover or focus it
 * and use the arrow keys to read each point.
 */
export function Timeline({
  points,
  measure,
  formatTime,
}: {
  points: TimelinePoint[];
  measure: "findings" | "score";
  formatTime: (at: number) => string;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const height = 224;
  const margin = { top: 16, right: 16, bottom: 30, left: 36 };
  const count = points.length;
  const plotWidth = Math.max(0, width - margin.left - margin.right);
  const plotHeight = height - margin.top - margin.bottom;
  const values = points.map((point) => point.value).filter((value): value is number => value !== null);
  const { max, ticks } = measure === "score" ? { max: 100, ticks: [0, 25, 50, 75, 100] } : niceScale(Math.max(1, ...values));
  const x = (index: number) => margin.left + (count <= 1 ? plotWidth / 2 : (index * plotWidth) / (count - 1));
  const y = (value: number) => margin.top + plotHeight - (value / max) * plotHeight;
  const unit = (value: number | null) =>
    value === null ? "no count (empty or syntax error)" : measure === "score" ? `score ${value}` : `${value} ${value === 1 ? "finding" : "findings"}`;

  // Runs of points with a value; a syntax error or an empty editor leaves a gap in the line.
  const runs: number[][] = [];
  let run: number[] = [];
  points.forEach((point, index) => {
    if (point.value === null) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(index);
  });
  if (run.length) runs.push(run);
  const path = (indexes: number[]) => indexes.map((index, step) => `${step ? "L" : "M"}${x(index)},${y(points[index].value!)}`).join("");
  const area = (indexes: number[]) => `${path(indexes)}L${x(indexes.at(-1)!)},${y(0)}L${x(indexes[0])},${y(0)}Z`;
  // With many changes, mark only the automatic fixes, the ends and the point being read.
  const markAll = count <= 60;

  function nearest(clientX: number) {
    const rect = box.current!.getBoundingClientRect();
    if (count <= 1) return 0;
    const index = Math.round(((clientX - rect.left - margin.left) / plotWidth) * (count - 1));
    return Math.min(count - 1, Math.max(0, index));
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const current = active ?? count - 1;
    const next =
      event.key === "ArrowLeft" ? current - 1 : event.key === "ArrowRight" ? current + 1 : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : null;
    if (next === null) return;
    event.preventDefault();
    setActive(Math.min(count - 1, Math.max(0, next)));
  }

  const point = active !== null ? points[active] : null;
  const firstTime = count ? formatTime(points[0].at) : "";
  const lastTime = count ? formatTime(points[count - 1].at) : "";
  const tipX = active !== null ? x(active) : 0;
  const tipY = point?.value != null ? y(point.value) : margin.top;
  const align = tipX < 90 ? "start" : tipX > width - 90 ? "end" : "center";
  const marker = (index: number, size: number) => {
    const cx = x(index);
    const cy = y(points[index].value!);
    return points[index].auto ? (
      <path d={`M${cx},${cy - size - 1}L${cx + size + 1},${cy}L${cx},${cy + size + 1}L${cx - size - 1},${cy}Z`} />
    ) : (
      <circle cx={cx} cy={cy} r={size} />
    );
  };

  return (
    <div className="space-y-3">
      {canFix && (
        <Legend
          items={[
            { label: "Change", swatch: "bg-primary", shape: "circle" },
            { label: "Automatic fix", swatch: "bg-primary", shape: "diamond" },
          ]}
        />
      )}
      <div
        ref={box}
        tabIndex={0}
        role="group"
        aria-roledescription="chart"
        aria-label={`${measure === "score" ? "Score" : "Findings"} after each of ${count} ${count === 1 ? "change" : "changes"}. Use the left and right arrow keys to read each change.`}
        onKeyDown={onKeyDown}
        onFocus={() => setActive((current) => current ?? count - 1)}
        onBlur={() => setActive(null)}
        onPointerMove={(event) => setActive(nearest(event.clientX))}
        onPointerLeave={() => setActive(null)}
        className="relative touch-pan-y rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        style={{ height }}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden className="block overflow-visible">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={margin.left} x2={width - margin.right} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
                <text x={margin.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-muted-foreground text-[11px]">
                  {tick}
                </text>
              </g>
            ))}
            {runs.map((indexes) => (
              <path key={`area-${indexes[0]}`} d={area(indexes)} className="fill-primary/10" />
            ))}
            {runs.map((indexes) => (
              <path
                key={`line-${indexes[0]}`}
                d={path(indexes)}
                fill="none"
                className="stroke-primary"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {active !== null && (
              <line x1={tipX} x2={tipX} y1={margin.top} y2={margin.top + plotHeight} className="stroke-muted-foreground/50" strokeWidth={1} />
            )}
            <g className="fill-primary stroke-card" strokeWidth={2}>
              {points.map((item, index) =>
                item.value !== null && index !== active && (markAll || item.auto || index === 0 || index === count - 1) ? (
                  <g key={index}>{marker(index, 5)}</g>
                ) : null,
              )}
              {point?.value != null && active !== null && marker(active, 6.5)}
            </g>
            {count > 0 && (
              <>
                <text x={count === 1 ? x(0) : margin.left} y={height - 8} textAnchor={count === 1 ? "middle" : "start"} className="fill-muted-foreground text-[11px]">
                  {firstTime}
                </text>
                {count > 1 && lastTime !== firstTime && (
                  <text x={width - margin.right} y={height - 8} textAnchor="end" className="fill-muted-foreground text-[11px]">
                    {lastTime}
                  </text>
                )}
              </>
            )}
          </svg>
        )}
        {point && (
          <div
            className="pointer-events-none absolute z-10 w-max max-w-56 rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-md"
            style={{
              left: tipX,
              top: tipY,
              transform: `translate(${align === "start" ? "-12px" : align === "end" ? "calc(-100% + 12px)" : "-50%"}, calc(-100% - 12px))`,
            }}
          >
            <p className="text-muted-foreground">{formatTime(point.at)}</p>
            <p className="mt-0.5 font-medium">{point.label}</p>
            <p className="mt-0.5">{unit(point.value)}</p>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {point ? `${formatTime(point.at)}: ${point.label}, ${unit(point.value)}` : ""}
        </p>
      </div>
    </div>
  );
}
