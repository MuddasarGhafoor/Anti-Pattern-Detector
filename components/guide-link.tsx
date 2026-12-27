"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpenText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The guide icon in the header, highlighted on the guide itself. */
export function GuideLink() {
  const active = usePathname() === "/guide";
  return (
    <Link
      href="/guide"
      aria-label="Guide"
      title="Guide: team, anti-patterns and papers"
      aria-current={active ? "page" : undefined}
      className={cn(buttonVariants({ variant: "ghost", size: "icon-lg" }), active && "bg-muted")}
    >
      <BookOpenText />
    </Link>
  );
}
