import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, WandSparkles } from "lucide-react";
import { CodeBlock } from "@/components/code/code-block";
import { Container } from "@/components/container";
import { MemberAvatar } from "@/components/member-avatar";
import { FadeIn, MotionProvider, Stagger, StaggerItem } from "@/components/motion";
import { Section, SectionHeading } from "@/components/section";
import { SeverityDot } from "@/components/severity";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { antiPatternById, antiPatterns } from "@/content/anti-patterns";
import { heroSnippet, internals, refactorSnippet, steps } from "@/content/home";
import { papers } from "@/content/papers";
import { site } from "@/content/site";
import { team } from "@/content/team";
import { analyze, fixAll } from "@/lib/detector/analyze";
import { plainMessage } from "@/lib/detector/report";
import { canFix } from "@/lib/edition";
import { marksFromFindings } from "@/lib/marks";
import { cn } from "@/lib/utils";

// The title, description and link preview come from the layout.
export const metadata: Metadata = { alternates: { canonical: "/" } };

function findingsOf(code: string, fileName: string) {
  const result = analyze(code, { fileName });
  return result.ok ? result.findings : [];
}

export default function Home() {
  const heroFindings = findingsOf(heroSnippet.code, heroSnippet.fileName);
  const beforeFindings = findingsOf(refactorSnippet.code, refactorSnippet.fileName);
  const after = canFix ? fixAll(refactorSnippet.code, { fileName: refactorSnippet.fileName }) : null;

  return (
    <>
      <SiteHeader />

      <MotionProvider>
        <main className="flex-1">
          {/* Hero */}
          <section>
            <Container className="grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
              <Stagger>
                <StaggerItem>
                  <p className="font-mono text-xs text-muted-foreground">
                    {site.course} · {site.assignment}
                  </p>
                </StaggerItem>
                <StaggerItem>
                  <h1 className="mt-4 text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-5xl">
                    Find the anti-patterns in your JavaScript and React code.
                    {canFix && <span className="text-primary"> Then fix them all.</span>}
                  </h1>
                </StaggerItem>
                <StaggerItem>
                  <p className="mt-6 max-w-xl text-lg text-pretty text-muted-foreground">
                    Paste a file and see every place it uses one of 20 anti-patterns from research papers, and why each one hurts.
                    {canFix && " Every finding comes with an automatic fix, based on the solution in the paper."}
                  </p>
                </StaggerItem>
                <StaggerItem className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Link href="/detector" className={cn(buttonVariants({ size: "lg" }), "h-11 px-5")}>
                    Open the detector
                    <ArrowRight data-icon="inline-end" />
                  </Link>
                  <Link href="/anti-patterns" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-5")}>
                    Browse the 20 anti-patterns
                  </Link>
                </StaggerItem>
                <StaggerItem>
                  <dl className="mt-10 grid max-w-md grid-cols-3 gap-4 border-t pt-6">
                    {[
                      { value: antiPatterns.length, label: "anti-patterns" },
                      canFix ? { value: antiPatterns.length, label: "automatic fixes" } : { value: papers.length, label: "research papers" },
                      { value: team.length, label: "members" },
                    ].map((stat) => (
                      <div key={stat.label}>
                        <dt className="sr-only">{stat.label}</dt>
                        <dd className="font-mono text-2xl font-medium tabular-nums">{stat.value}</dd>
                        <dd className="mt-1 text-xs text-muted-foreground">{stat.label}</dd>
                      </div>
                    ))}
                  </dl>
                </StaggerItem>
              </Stagger>

              <FadeIn delay={0.2} y={28} className="min-w-0">
                <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
                  <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
                    <span className="font-mono text-xs text-muted-foreground">{heroSnippet.fileName}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="font-mono text-foreground">{heroFindings.length}</span> findings
                    </span>
                  </div>
                  <CodeBlock code={heroSnippet.code} marks={marksFromFindings(heroFindings)} className="rounded-none border-0" />
                  <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-xs text-muted-foreground">
                    <span>{canFix ? "All of them can be fixed automatically" : "Found by the detector when this page was built"}</span>
                    {canFix && (
                      <span className="inline-flex items-center gap-1 font-medium text-primary">
                        <WandSparkles className="size-3.5" />
                        Fix all
                      </span>
                    )}
                  </div>
                </div>
              </FadeIn>
            </Container>
          </section>

          {/* How it works */}
          <Section id="how-it-works" eyebrow="01 / How it works" title={canFix ? "Three steps from messy to clean" : "Three steps to a clear answer"}>
            <Stagger as="ol" className="grid gap-x-8 gap-y-10 sm:grid-cols-3">
              {steps.map((step, index) => (
                <StaggerItem as="li" key={step.title} className="border-t pt-6">
                  <p className="font-mono text-3xl text-muted-foreground tabular-nums">{String(index + 1).padStart(2, "0")}</p>
                  <h3 className="mt-3 font-semibold">{step.title}</h3>
                  <p className="mt-2 text-sm text-pretty text-muted-foreground">{step.text}</p>
                </StaggerItem>
              ))}
            </Stagger>
          </Section>

          {/* One file with its findings (and, in the refactoring version, after Fix all) */}
          <Section
            id={canFix ? "refactoring" : "findings"}
            eyebrow={canFix ? "02 / Refactoring" : "02 / Findings"}
            title={canFix ? "The same file, before and after" : "What a result looks like"}
            intro={
              canFix
                ? "The detector marks the anti-patterns, and Fix all rewrites them the way the papers suggest."
                : "Each finding points at the exact code, names the anti-pattern and says what's wrong."
            }
          >
            <div className={cn("grid gap-4", after && "lg:grid-cols-2")}>
              <FadeIn className="min-w-0">
                <CodeBlock
                  code={refactorSnippet.code}
                  marks={marksFromFindings(beforeFindings)}
                  tone="removed"
                  title={after ? `Before · ${beforeFindings.length} findings` : `${refactorSnippet.fileName} · ${beforeFindings.length} findings`}
                />
              </FadeIn>
              {after && (
                <FadeIn delay={0.1} className="min-w-0">
                  <CodeBlock
                    code={after.code}
                    tone="added"
                    title={`After Fix all · ${findingsOf(after.code, refactorSnippet.fileName).length} findings`}
                  />
                </FadeIn>
              )}
            </div>
            <ul className={cn("mt-8 grid gap-3 text-sm sm:grid-cols-2", canFix && "lg:grid-cols-4")}>
              {beforeFindings.map((finding) => (
                <li key={finding.key} className="flex gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span>
                    <span className="font-medium">{antiPatternById[finding.ruleId].name}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      on line {finding.line}: {plainMessage(finding.fix?.label ?? finding.message)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Section>

          {/* The 20 anti-patterns by member */}
          <Section
            id="anti-patterns"
            eyebrow="03 / Coverage"
            title="20 anti-patterns, five per member"
            intro="Eight are about promises and async/await, five about React and seven about security. Every one has its own page with examples."
          >
            <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {team.map((member) => (
                <StaggerItem key={member.id} className="flex flex-col rounded-xl border bg-card p-5">
                  <div className="flex items-center gap-3">
                    <MemberAvatar member={member} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{member.name}</p>
                      <p className="text-xs text-muted-foreground">{member.focus}</p>
                    </div>
                  </div>
                  <ul className="mt-5 space-y-2.5 text-sm">
                    {antiPatterns
                      .filter((pattern) => pattern.owner === member.id)
                      .map((pattern) => (
                        <li key={pattern.id}>
                          <Link
                            href={`/anti-patterns/${pattern.id}`}
                            className="group flex items-center justify-between gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            <span className="flex items-center gap-2">
                              <SeverityDot severity={pattern.severity} />
                              <span className="group-hover:underline">{pattern.name}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                  </ul>
                </StaggerItem>
              ))}
            </Stagger>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <SeverityDot severity="high" /> High: security holes and slow loops
              </span>
              <span className="inline-flex items-center gap-1.5">
                <SeverityDot severity="medium" /> Medium: wasted work and smaller risks
              </span>
              <span className="inline-flex items-center gap-1.5">
                <SeverityDot severity="low" /> Low: a small extra step
              </span>
            </div>
          </Section>

          {/* The research papers */}
          <Section id="papers" eyebrow="04 / Research" title="Three papers, problem and solution" intro="Each paper describes the anti-patterns and how to get rid of them.">
            <Stagger as="ul" className="grid gap-4 lg:grid-cols-3">
              {papers.map((paper) => (
                <StaggerItem as="li" key={paper.id} className="flex flex-col rounded-xl border bg-card p-6">
                  <p className="text-xs text-muted-foreground">
                    {paper.venue}, {paper.year}
                  </p>
                  <h3 className="mt-3 font-semibold text-balance">{paper.title}</h3>
                  <p className="mt-2 flex-1 text-sm text-pretty text-muted-foreground">{paper.about}</p>
                  <a
                    href={paper.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex items-center gap-1 self-start text-sm font-medium hover:underline"
                  >
                    Read the paper
                    <ArrowUpRight className="size-3.5 text-muted-foreground" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </StaggerItem>
              ))}
            </Stagger>
          </Section>

          {/* Under the hood */}
          <Section id="under-the-hood" eyebrow="05 / Under the hood" title="Built like a real tool">
            {/* gap-px over bg-border draws 1px lines between the cells; only the contents animate. */}
            <Stagger className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
              {internals.map((item) => (
                <div key={item.title} className="bg-background p-6 sm:p-8">
                  <StaggerItem>
                    <h3 className="font-semibold">{item.title}</h3>
                    <p className="mt-2 text-sm text-pretty text-muted-foreground">{item.text}</p>
                  </StaggerItem>
                </div>
              ))}
            </Stagger>
          </Section>

          {/* Closing call to action */}
          <Section>
            <FadeIn className="flex flex-col gap-8 rounded-xl border bg-card p-8 sm:p-12 lg:flex-row lg:items-center lg:justify-between">
              <SectionHeading
                title="Try it on your own code"
                intro="Paste a file from your last project and see what it finds. Nothing leaves your browser."
              />
              <Link href="/detector" className={cn(buttonVariants({ size: "lg" }), "h-11 shrink-0 self-start px-5 lg:self-center")}>
                Open the detector
                <ArrowRight data-icon="inline-end" />
              </Link>
            </FadeIn>
          </Section>
        </main>
      </MotionProvider>

      <SiteFooter />
    </>
  );
}
