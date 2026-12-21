import type { Severity } from "@/content/anti-patterns";
import type { LineMark } from "@/lib/marks";
import { InlineCode } from "@/components/inline-code";
import { highlightLines } from "@/lib/highlight";
import { cn } from "@/lib/utils";

type CodeBlockProps = {
  code: string;
  /** Marks keyed by 1-based line number; their messages show under the line. */
  marks?: Map<number, LineMark[]>;
  /** "added" / "removed" backgrounds for before/after views. */
  tone?: "default" | "removed" | "added";
  title?: string;
  /** Line numbers on the left (off for short snippets in narrow spaces). */
  numbers?: boolean;
  className?: string;
};

const markTone: Record<Severity, string> = {
  high: "bg-high/10 [&>span:first-child]:text-high [&>span:first-child]:border-high",
  medium: "bg-medium/10 [&>span:first-child]:text-medium [&>span:first-child]:border-medium",
  low: "bg-low/10 [&>span:first-child]:text-low [&>span:first-child]:border-low",
};

const dotTone: Record<Severity, string> = { high: "bg-high", medium: "bg-medium", low: "bg-low" };
const rank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

/** Static, server-rendered code with line numbers, syntax colors and optional finding marks. */
export function CodeBlock({ code, marks, tone = "default", title, numbers = true, className }: CodeBlockProps) {
  // A file's final line break would show as an empty numbered line.
  const lines = highlightLines(code.replace(/\n$/, ""));

  return (
    <figure className={cn("overflow-hidden rounded-xl border bg-code", className)}>
      {title && (
        <figcaption className="flex items-center gap-2 border-b px-4 py-2 font-mono text-xs text-muted-foreground">
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              tone === "removed" ? "bg-high" : tone === "added" ? "bg-[oklch(0.65_0.15_150)]" : "bg-border",
            )}
          />
          {title}
        </figcaption>
      )}
      {/* @container: finding messages size themselves to the visible width (100cqw). */}
      <pre className="@container overflow-x-auto py-3 font-mono text-[12.5px] leading-[1.65]">
        <code className="grid min-w-max">
          {lines.map((tokens, index) => {
            const number = index + 1;
            const lineMarks = marks?.get(number) ?? [];
            // The line takes the color of its most severe finding.
            const mark = [...lineMarks].sort((a, b) => rank[a.severity] - rank[b.severity])[0];
            return (
              <span key={number} className="contents">
                <span className={cn("flex pr-4", mark && markTone[mark.severity])}>
                  {numbers ? (
                    <span
                      className={cn(
                        "w-11 shrink-0 border-l-2 border-transparent pr-3 text-right text-muted-foreground/70 select-none",
                        mark && "font-medium",
                      )}
                    >
                      {number}
                    </span>
                  ) : (
                    <span aria-hidden className="w-4 shrink-0" />
                  )}
                  <span className="whitespace-pre">
                    {tokens.length ? tokens.map((token, i) => <span key={i} className={token.className || undefined}>{token.text}</span>) : " "}
                  </span>
                </span>
                {lineMarks.map((item, i) => (
                  <span
                    key={i}
                    className={cn(
                      // As wide as the visible box and pinned to its left edge, so a message stays
                      // readable even when long code lines scroll sideways.
                      "sticky left-0 flex w-[100cqw] items-start gap-2 py-1 pr-4 pl-11 font-sans text-xs text-muted-foreground",
                      markTone[item.severity],
                    )}
                  >
                    <span aria-hidden className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", dotTone[item.severity])} />
                    <span className="whitespace-normal">
                      <InlineCode text={item.message} />
                    </span>
                  </span>
                ))}
              </span>
            );
          })}
        </code>
      </pre>
    </figure>
  );
}
