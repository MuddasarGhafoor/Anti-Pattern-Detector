import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { Container } from "@/components/container";
import { GitHubMark } from "@/components/github-mark";
import { PatternDetails } from "@/components/guide/pattern-details";
import { PatternList } from "@/components/guide/pattern-list";
import { LinkedInMark } from "@/components/linkedin-mark";
import { MemberAvatar } from "@/components/member-avatar";
import { SeverityDot } from "@/components/severity";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { antiPatterns } from "@/content/anti-patterns";
import { papers } from "@/content/papers";
import { assignments, site } from "@/content/site";
import { team, type Member } from "@/content/team";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  path: "/guide",
  title: "Guide",
  description: "The team, their 20 anti-patterns with examples, and the three research papers behind them.",
});

const profiles = [
  { key: "github", label: "GitHub", Mark: GitHubMark },
  { key: "linkedin", label: "LinkedIn", Mark: LinkedInMark },
] as const;

const smallLink = "inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground";

/** A row of the page: its heading on the left (it stays in view on wide screens), the content on the right. */
function Row({ id, heading, children }: { id: string; heading: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-16 border-t">
      <Container className="grid gap-6 py-10 sm:py-12 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
        <div className="lg:sticky lg:top-24 lg:self-start">{heading}</div>
        {children}
      </Container>
    </section>
  );
}

function MemberHeading({ member }: { member: Member }) {
  return (
    <>
      <div className="flex items-center gap-3 lg:flex-col lg:items-start">
        <MemberAvatar member={member} className="size-11 text-sm" />
        <div>
          <h2 className="font-semibold">{member.name}</h2>
          <p className="font-mono text-xs text-muted-foreground">
            <span className="sr-only">Roll number </span>
            {member.rollNumber}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{member.focus}</p>
        </div>
      </div>
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs lg:flex-col">
        {profiles.map(({ key, label, Mark }) => {
          const href = member[key];
          if (!href) return null;
          return (
            <a key={key} href={href} target="_blank" rel="noopener noreferrer" className={smallLink}>
              <Mark className="size-3.5" />
              {label}
              <span className="sr-only">
                profile of {member.name} (opens in a new tab)
              </span>
            </a>
          );
        })}
      </p>
    </>
  );
}

function SectionHeading({ title, text }: { title: string; text: string }) {
  return (
    <>
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm text-pretty text-muted-foreground">{text}</p>
    </>
  );
}

export default function GuidePage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Container className="py-10 sm:py-12">
          <p className="font-mono text-xs text-muted-foreground">
            {site.course} · {site.assignment}
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Guide</h1>
          <p className="mt-4 max-w-2xl text-pretty text-muted-foreground">
            A group project at {site.university}. Each of the four members worked on five anti-patterns from research papers. Open one to
            see it in code, why it&apos;s a problem and how it&apos;s found.
          </p>
          <nav aria-label="On this page" className="mt-8 flex flex-wrap gap-2 text-sm">
            {team.map((member) => (
              <a
                key={member.id}
                href={`#${member.id}`}
                className="inline-flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 transition-colors hover:bg-muted"
              >
                <MemberAvatar member={member} className="size-6 text-[10px]" />
                {member.name}
              </a>
            ))}
            <a href="#papers" className="inline-flex items-center rounded-full border bg-card px-3 py-1 transition-colors hover:bg-muted">
              Papers
            </a>
            <a href="#assignments" className="inline-flex items-center rounded-full border bg-card px-3 py-1 transition-colors hover:bg-muted">
              Assignments
            </a>
          </nav>
        </Container>

        {team.map((member) => (
          <Row key={member.id} id={member.id} heading={<MemberHeading member={member} />}>
            <PatternList
              items={antiPatterns
                .filter((pattern) => pattern.owner === member.id)
                .map((pattern) => ({
                  id: pattern.id,
                  name: pattern.name,
                  summary: pattern.summary,
                  severity: pattern.severity,
                  details: <PatternDetails pattern={pattern} />,
                }))}
            />
          </Row>
        ))}

        <Row
          id="papers"
          heading={<SectionHeading title="Research papers" text="Every anti-pattern comes from one of these three papers." />}
        >
          <ul className="grid gap-4">
            {papers.map((paper) => (
              <li key={paper.id} className="rounded-xl border bg-card p-5">
                <h3 className="font-semibold text-balance">
                  <a href={paper.url} target="_blank" rel="noopener noreferrer" className="group hover:underline">
                    {paper.title}
                    <ArrowUpRight className="ml-1 inline size-4 text-muted-foreground group-hover:text-foreground" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </h3>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {paper.authors}. {paper.venue}, {paper.year}.
                </p>
                <p className="mt-3 text-sm text-pretty">{paper.about}</p>
                <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t pt-4 text-xs">
                  {antiPatterns
                    .filter((pattern) => pattern.paper === paper.id)
                    .map((pattern) => (
                      <li key={pattern.id}>
                        <a href={`#${pattern.id}`} className={smallLink}>
                          <SeverityDot severity={pattern.severity} />
                          {pattern.name}
                        </a>
                      </li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        </Row>

        <Row
          id="assignments"
          heading={<SectionHeading title="Two assignments" text="Two sites with the same detection rules and the same 20 anti-patterns." />}
        >
          <ol className="grid gap-4 md:grid-cols-2">
            {assignments.map((assignment) => {
              const isThis = assignment.name === site.name;
              return (
                <li key={assignment.label} className="flex flex-col rounded-xl border bg-card p-5">
                  <p className="text-xs text-muted-foreground">
                    {assignment.label}
                    {isThis && <span className="font-medium text-primary"> · this site</span>}
                  </p>
                  <h3 className="mt-1.5 font-semibold">{assignment.name}</h3>
                  <p className="mt-2 flex-1 text-sm text-pretty text-muted-foreground">{assignment.text}</p>
                  <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                    {!isThis && (
                      <a href={assignment.url} target="_blank" rel="noopener noreferrer" className={smallLink}>
                        <ArrowUpRight className="size-3.5" />
                        Open the site
                        <span className="sr-only">(opens in a new tab)</span>
                      </a>
                    )}
                    <a href={assignment.repoUrl} target="_blank" rel="noopener noreferrer" className={smallLink}>
                      <GitHubMark className="size-3.5" />
                      Source code
                      <span className="sr-only">(on GitHub, opens in a new tab)</span>
                    </a>
                  </p>
                </li>
              );
            })}
          </ol>
        </Row>
      </main>
      <SiteFooter />
    </>
  );
}
