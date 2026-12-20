import { Fragment } from "react";
import { cn } from "@/lib/utils";

/** Renders text where `backticks` mark code, as used in finding messages and the catalog. */
export function InlineCode({ text, className }: { text: string; className?: string }) {
  const parts = text.split("`");
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <code key={index} className={cn("rounded-sm bg-muted px-1 py-px font-mono text-[0.85em] text-foreground", className)}>
            {part}
          </code>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}
