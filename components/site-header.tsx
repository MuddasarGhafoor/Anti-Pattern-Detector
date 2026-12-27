import { ArrowUpRight, WandSparkles } from "lucide-react";
import { Container } from "@/components/container";
import { GitHubMark } from "@/components/github-mark";
import { GuideLink } from "@/components/guide-link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { otherSite, site } from "@/content/site";
import { cn } from "@/lib/utils";

/** Top bar, the same on every page: the logo (home, the tool) on the left; the other site, guide, GitHub and theme on the right. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-sm">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Logo compactOnMobile />
        <div className="flex items-center gap-1">
          <a
            href={otherSite.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${otherSite.name} (in a new tab)`}
            title={`${otherSite.name}: ${otherSite.label}`}
            className={cn(buttonVariants({ variant: "outline" }), "mr-1")}
          >
            <WandSparkles className="max-sm:hidden" />
            <span className="capitalize min-[360px]:normal-case">
              <span className="max-[359px]:hidden">Open the </span>
              {otherSite.tool}
            </span>
            <ArrowUpRight data-icon="inline-end" className="text-muted-foreground" />
          </a>
          <GuideLink />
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
        </div>
      </Container>
    </header>
  );
}
