import Link from "next/link";
import { Container } from "@/components/container";
import { GitHubMark } from "@/components/github-mark";
import { Logo } from "@/components/logo";
import { MobileNav } from "@/components/mobile-nav";
import { NavLinks } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { site } from "@/content/site";
import { cn } from "@/lib/utils";

type SiteHeaderProps = {
  /** Full width, for the detector's edge-to-edge workspace. */
  wide?: boolean;
  /** The "Open detector" button (hidden on the detector itself). */
  cta?: boolean;
};

/** Top bar: logo, section links, the GitHub and theme icons, and a shortcut to the detector. */
export function SiteHeader({ wide = false, cta = true }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-sm">
      <Container className={cn("flex h-16 items-center justify-between gap-4", wide && "max-w-none")}>
        <div className="flex items-center gap-6">
          <Logo compactOnMobile />
          <NavLinks />
        </div>
        <div className="flex items-center gap-1">
          <a
            href={site.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Source code on GitHub (opens in a new tab)"
            title="Source code on GitHub"
            className={buttonVariants({ variant: "ghost", size: "icon-lg" })}
          >
            <GitHubMark />
          </a>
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
