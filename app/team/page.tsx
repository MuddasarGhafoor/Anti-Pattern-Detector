import type { Metadata } from "next";
import Link from "next/link";
import { ListChecks, WandSparkles } from "lucide-react";
import { Container } from "@/components/container";
import { GitHubMark } from "@/components/github-mark";
import { LinkedInMark } from "@/components/linkedin-mark";
import { MemberAvatar } from "@/components/member-avatar";
import { Section } from "@/components/section";
import { SeverityDot } from "@/components/severity";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { antiPatterns } from "@/content/anti-patterns";
import { repoLink, site } from "@/content/site";
import { team, type Member } from "@/content/team";
import { pageMetadata } from "@/lib/metadata";
import { cn } from "@/lib/utils";

export const metadata: Metadata = pageMetadata({
  path: "/team",
  title: "Team",
  description: `The four members of the ${site.course} group behind the Anti-Pattern Detector.`,
});

const fixable = antiPatterns.filter((pattern) => pattern.autoFix).length;

const assignments = [
  {
    label: "Assignment 1",
    title: "Detection",
    text: "Paste code or upload a file, and the tool shows every anti-pattern it contains: where it is, why it's a problem and how to fix it.",
  },
  {
    label: "Assignment 2",
    title: "Refactoring",
    text: `Remove the anti-patterns. ${fixable} of the 20 have automatic fixes (one at a time or all at once), with a before and after comparison. The other ${antiPatterns.length - fixable} have step-by-step guides written for your own code.`,
  },
];

const profiles = [
  { key: "github", label: "GitHub", Mark: GitHubMark },
  { key: "linkedin", label: "LinkedIn", Mark: LinkedInMark },
] as const;

/** A member's GitHub and LinkedIn as icon links (only the ones we have). */
function ProfileLinks({ member }: { member: Member }) {
  return (
    <div className="-mr-2 flex shrink-0 items-center">
      {profiles.map(({ key, label, Mark }) => {
        const href = member[key];
        if (!href) return null;
        return (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${member.name} on ${label} (opens in a new tab)`}
            title={label}
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "text-muted-foreground")}
          >
            <Mark />
          </a>
        );
      })}
    </div>
  );
}

export default function TeamPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Container className="py-10 sm:py-12">
          <p className="font-mono text-xs text-muted-foreground">Team</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Who built it</h1>
          <p className="mt-4 max-w-2xl text-pretty text-muted-foreground">
            A {site.course} group project at {site.university}. Each member researched five anti-patterns and wrote
            their detection rules, automatic fixes and catalog pages.
          </p>

          <ul className="mt-10 grid gap-4 md:grid-cols-2">
            {team.map((member) => (
              <li key={member.id} className="@container flex flex-col rounded-xl border bg-card p-6">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <MemberAvatar member={member} className="size-12 text-sm" />
                    <div>
                      <h2 className="font-semibold">{member.name}</h2>
                      {/* One line on wide cards; on narrow ones (phones, tablets) the focus gets its own line. */}
                      <p className="font-mono text-xs text-muted-foreground">
                        <span className="sr-only">Roll number </span>
                        {member.rollNumber}
                        <span className="hidden @sm:inline"> · </span>
                        <span className="block @sm:inline">{member.focus}</span>
                      </p>
                    </div>
                  </div>
                  <ProfileLinks member={member} />
                </div>
                <ul className="mt-6 flex-1 divide-y border-y text-sm">
                  {antiPatterns
                    .filter((pattern) => pattern.owner === member.id)
                    .map((pattern) => (
                      <li key={pattern.id}>
                        <Link
                          href={`/anti-patterns/${pattern.id}`}
                          className="group flex items-center justify-between gap-3 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <span className="flex items-center gap-2.5">
                            <SeverityDot severity={pattern.severity} />
                            <span className="group-hover:underline">{pattern.name}</span>
                          </span>
                          {pattern.autoFix ? (
                            <WandSparkles aria-label="Has an automatic fix" className="size-3.5 shrink-0 text-muted-foreground" />
                          ) : (
                            <ListChecks aria-label="Has a step-by-step guide" className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                        </Link>
                      </li>
                    ))}
                </ul>
                <a
                  href={repoLink(`lib/rules/${member.id}`, "folder")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 self-start font-mono text-xs text-muted-foreground hover:text-foreground"
                >
                  <GitHubMark className="size-3.5" />
                  lib/rules/{member.id}/
                  <span className="sr-only">(source code on GitHub, opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </Container>

        <Section eyebrow="The brief" title="Two assignments, one tool">
          <ol className="grid gap-4 md:grid-cols-2">
            {assignments.map((assignment) => (
              <li key={assignment.label} className="rounded-xl border bg-card p-6">
                <p className="font-mono text-xs text-muted-foreground">{assignment.label}</p>
                <h3 className="mt-2 font-semibold">{assignment.title}</h3>
                <p className="mt-2 text-sm text-pretty text-muted-foreground">{assignment.text}</p>
              </li>
            ))}
          </ol>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
