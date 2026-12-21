import { Container } from "@/components/container";
import { GitHubMark } from "@/components/github-mark";
import { Logo } from "@/components/logo";
import { MobileNav } from "@/components/mobile-nav";
import { NavLinks, TeamLink } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { site } from "@/content/site";

/** Top bar, the same on every page: logo and section links on the left; team, GitHub and theme icons on the right. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-sm">
      <Container className="flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Logo compactOnMobile />
          <NavLinks />
        </div>
        <div className="flex items-center gap-1">
          <TeamLink />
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
        </div>
      </Container>
    </header>
  );
}
