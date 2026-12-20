import Link from "next/link";
import { Container } from "@/components/container";
import { Logo } from "@/components/logo";
import { MobileNav } from "@/components/mobile-nav";
import { NavLinks } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type SiteHeaderProps = {
  /** Full width, for the detector's edge-to-edge workspace. */
  wide?: boolean;
  /** The "Open detector" button (hidden on the detector itself). */
  cta?: boolean;
};

/** Top bar: logo, section links, theme toggle and a shortcut to the detector. */
export function SiteHeader({ wide = false, cta = true }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-sm">
      <Container className={cn("flex h-16 items-center justify-between gap-4", wide && "max-w-none")}>
        <div className="flex items-center gap-6">
          <Logo compactOnMobile />
          <NavLinks />
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <MobileNav />
          {cta && (
            <Link href="/detector" className={cn(buttonVariants({ size: "lg" }), "ml-1.5 max-sm:hidden")}>
              Open detector
            </Link>
          )}
        </div>
      </Container>
    </header>
  );
}
