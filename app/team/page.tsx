import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, WandSparkles } from "lucide-react";
import { Container } from "@/components/container";
import { MemberAvatar } from "@/components/member-avatar";
import { Section } from "@/components/section";
import { SeverityDot } from "@/components/severity";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { antiPatterns } from "@/content/anti-patterns";
import { site } from "@/content/site";
import { team } from "@/content/team";

export const metadata: Metadata = {
  title: "Team",
  description: `The four members of the ${site.course} group behind the Anti-Pattern Detector.`,
};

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
    text: `Remove the anti-patterns. ${fixable} of the 20 have automatic fixes (one at a time or all at once), with a before and after comparison.`,
  },
];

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
              <li key={member.id} className="flex flex-col rounded-xl border bg-card p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <MemberAvatar member={member} className="size-12 text-sm" />
                    <div>
                      <h2 className="font-semibold">{member.name}</h2>
                      <p className="font-mono text-xs text-muted-foreground">
                        Roll no. {member.rollNumber} · {member.focus}
                      </p>
                    </div>
                  </div>
                  {member.github && (
                    <a
                      href={member.github}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      GitHub
                      <ArrowUpRight className="size-3.5" />
                    </a>
                  )}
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
                          {pattern.autoFix && (
                            <WandSparkles aria-label="Has an automatic fix" className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                        </Link>
                      </li>
                    ))}
                </ul>
                <p className="mt-4 font-mono text-xs text-muted-foreground">lib/rules/{member.id}/</p>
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
