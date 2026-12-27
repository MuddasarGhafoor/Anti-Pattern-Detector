"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { InlineCode } from "@/components/inline-code";
import { SeverityLabel } from "@/components/severity";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { AntiPatternId, Severity } from "@/content/anti-patterns";

type Item = {
  id: AntiPatternId;
  name: string;
  summary: string;
  severity: Severity;
  /** Rendered on the server: the example, the explanations and the links. */
  details: React.ReactNode;
};

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/**
 * One member's anti-patterns as rows that open. A link to `#<id>` opens that one, and so does the
 * browser's own page search (closed rows stay in the page for it).
 */
export function PatternList({ items }: { items: Item[] }) {
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash.slice(1), () => "");
  const [open, setOpen] = useState<string[]>([]);
  const [lastHash, setLastHash] = useState("");

  if (hash !== lastHash) {
    setLastHash(hash);
    if (items.some((item) => item.id === hash) && !open.includes(hash)) setOpen([...open, hash]);
  }

  // Clicking a link to the row that's already in the address doesn't change the hash: open it anyway.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      const id = link?.hash.slice(1);
      if (id && items.some((item) => item.id === id)) setOpen((current) => (current.includes(id) ? current : [...current, id]));
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [items]);

  return (
    <Accordion multiple hiddenUntilFound value={open} onValueChange={setOpen} className="overflow-hidden rounded-xl border bg-card">
      {items.map((item) => (
        <AccordionItem key={item.id} id={item.id} value={item.id} className="scroll-mt-20">
          <AccordionTrigger className="px-4 py-4 hover:bg-muted/50 focus-visible:ring-inset sm:px-5">
            <span className="grid flex-1 gap-x-4 gap-y-1.5 sm:grid-cols-[1fr_auto]">
              <span className="font-semibold">{item.name}</span>
              <SeverityLabel severity={item.severity} className="max-sm:order-last" />
              <span className="text-sm text-pretty text-muted-foreground sm:col-span-2">
                <InlineCode text={item.summary} />
              </span>
            </span>
          </AccordionTrigger>
          <AccordionContent className="border-t p-4 sm:p-5">{item.details}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
