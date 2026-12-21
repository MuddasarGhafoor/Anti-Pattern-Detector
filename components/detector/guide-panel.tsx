"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Check, CircleCheck, CircleDashed, CircleDot, LoaderCircle, LocateFixed, TriangleAlert } from "lucide-react";
import { antiPatternById, type AntiPatternId } from "@/content/anti-patterns";
import { CodeBlock } from "@/components/code/code-block";
import { InlineCode } from "@/components/inline-code";
import { SeverityLabel } from "@/components/severity";
import { Button } from "@/components/ui/button";
import type { Finding, GuideStep } from "@/lib/detector/types";
import { cn } from "@/lib/utils";

/** The guide as it was when the user opened it (shown after the finding is gone). */
export type OpenGuide = { id: string; ruleId: AntiPatternId; message: string; steps: GuideStep[] };

/** Whether the finding is still in the code: checked against the latest analysis. */
export type GuideStatus = "open" | "fixed" | "checking" | "error" | "empty";

type GuidePanelProps = {
  guide: OpenGuide;
  /** The same finding in the latest analysis, with steps for the code as it is now. */
  live: Finding | null;
  status: GuideStatus;
  /** Titles of the steps marked done. */
  done: string[];
  onToggleStep: (title: string) => void;
  onShowInCode: (range: { from: number; to: number }) => void;
  onBack: () => void;
};

function StatusLine({ status, live }: { status: GuideStatus; live: Finding | null }) {
  const where = live ? (live.line === live.endLine ? `line ${live.line}` : `lines ${live.line}–${live.endLine}`) : null;
  const content = {
    checking: [<LoaderCircle key="icon" className="size-3.5 animate-spin text-muted-foreground" />, "Checking your code…"],
    open: [<CircleDot key="icon" className="size-3.5 text-muted-foreground" />, `Still in your code${where ? `, ${where}` : ""}`],
    fixed: [<CircleCheck key="icon" className="size-3.5 text-primary" />, "Gone from your code"],
    error: [<TriangleAlert key="icon" className="size-3.5 text-high" />, "The code has a syntax error, so it can't be checked right now"],
    empty: [<CircleDashed key="icon" className="size-3.5 text-muted-foreground" />, "The editor is empty"],
  }[status];
  return (
    <p className="flex items-center gap-2 text-xs" aria-live="polite">
      {content[0]}
      <span>{content[1]}</span>
    </p>
  );
}

/** A step-by-step refactoring for one finding, in place of the findings list. */
export function GuidePanel({ guide, live, status, done, onToggleStep, onShowInCode, onBack }: GuidePanelProps) {
  const pattern = antiPatternById[guide.ruleId];
  const steps = live?.guide?.steps ?? guide.steps;
  const message = live?.message ?? guide.message;
  const doneCount = steps.filter((step) => done.includes(step.title)).length;
  const heading = useRef<HTMLHeadingElement>(null);

  // Move focus into the guide when it opens, so keyboard and screen reader users land on it.
  useEffect(() => {
    heading.current?.focus();
  }, [guide.id]);

  return (
    <section aria-labelledby="guide-title" className="flex min-h-0 flex-col">
      <div className="shrink-0 space-y-4 border-b p-4">
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" size="sm" className="-ml-2" onClick={onBack}>
            <ArrowLeft />
            Findings
          </Button>
          <SeverityLabel severity={pattern.severity} />
        </div>
        <div>
          <p className="font-mono text-xs text-muted-foreground">Step-by-step guide</p>
          <h2 id="guide-title" ref={heading} tabIndex={-1} className="mt-1 text-base font-semibold outline-none">
            {pattern.name}
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-pretty text-muted-foreground">
            <InlineCode text={message} />
          </p>
        </div>
        <StatusLine status={status} live={live} />
        <div>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="text-muted-foreground">Your progress</span>
            <span>
              {doneCount} of {steps.length} steps done
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Steps done"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={doneCount}
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-primary/15"
          >
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${steps.length ? (doneCount / steps.length) * 100 : 0}%` }}
            />
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <ol>
          {steps.map((step, index) => {
            const isDone = done.includes(step.title);
            return (
              <li key={step.title} className="relative flex gap-3 pb-6 last:pb-2">
                {index < steps.length - 1 && <span aria-hidden className="absolute top-7 bottom-1 left-3 w-px -translate-x-1/2 bg-border" />}
                <button
                  type="button"
                  aria-pressed={isDone}
                  aria-label={`Step ${index + 1} done`}
                  onClick={() => onToggleStep(step.title)}
                  className={cn(
                    "relative flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    isDone
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                  )}
                >
                  {isDone ? <Check className="size-3.5" /> : index + 1}
                </button>
                <div className="min-w-0 flex-1 pt-0.5">
                  <h3 className={cn("text-sm font-medium", isDone && "text-muted-foreground")}>{step.title}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-pretty text-muted-foreground">
                    <InlineCode text={step.text} />
                  </p>
                  {step.code && <CodeBlock code={step.code} numbers={false} className="mt-2.5" />}
                  {step.at && live && (
                    <Button variant="ghost" size="xs" className="mt-1.5 -ml-2 text-muted-foreground" onClick={() => onShowInCode(step.at!)}>
                      <LocateFixed />
                      Show in code
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {status === "fixed" && (
          <div className="mt-4 rounded-xl border bg-card p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <CircleCheck className="size-4 text-primary" />
              This finding is gone
            </p>
            <p className="mt-1 text-sm text-pretty text-muted-foreground">The detector no longer finds it in your code.</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={onBack}>
              <ArrowLeft />
              Back to findings
            </Button>
          </div>
        )}

        <Link
          href={`/anti-patterns/${pattern.id}`}
          className="mt-6 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground hover:underline"
        >
          More about {pattern.name}
          <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
    </section>
  );
}
