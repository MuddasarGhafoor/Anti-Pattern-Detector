import { severityLabel, type Severity } from "@/content/anti-patterns";
import { cn } from "@/lib/utils";

const dot: Record<Severity, string> = { high: "bg-high", medium: "bg-medium", low: "bg-low" };
const text: Record<Severity, string> = { high: "text-high", medium: "text-medium", low: "text-low" };

export function SeverityDot({ severity, className }: { severity: Severity; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", dot[severity], className)} />;
}

/** "High" / "Medium" / "Low" with a colored dot. */
export function SeverityLabel({ severity, className }: { severity: Severity; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", text[severity], className)}>
      <SeverityDot severity={severity} />
      {severityLabel[severity]}
    </span>
  );
}
