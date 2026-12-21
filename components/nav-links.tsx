"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { navLinks, teamLink } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** Header links; the current section is highlighted. */
export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
      {navLinks.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              active ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** The team page as an icon next to the GitHub and theme icons; highlighted on the team page. */
export function TeamLink() {
  const active = usePathname() === teamLink.href;
  return (
    <Link
      href={teamLink.href}
      aria-label={teamLink.label}
      title={teamLink.label}
      aria-current={active ? "page" : undefined}
      className={cn(buttonVariants({ variant: "ghost", size: "icon-lg" }), active && "bg-muted text-foreground")}
    >
      <Users />
    </Link>
  );
}
