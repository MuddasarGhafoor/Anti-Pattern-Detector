import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, Hand, ListChecks, WandSparkles } from "lucide-react";
import { CodeBlock } from "@/components/code/code-block";
import { Container } from "@/components/container";
import { GitHubMark } from "@/components/github-mark";
import { InlineCode } from "@/components/inline-code";
import { MemberAvatar } from "@/components/member-avatar";
import { SeverityLabel } from "@/components/severity";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { antiPatternById, antiPatternIds, antiPatterns, type AntiPatternId } from "@/content/anti-patterns";
import { repoLink } from "@/content/site";
import { memberById } from "@/content/team";
import { analyze, fixAll } from "@/lib/detector/analyze";
import { defaultSettings } from "@/lib/detector/settings";
import { pageMetadata } from "@/lib/metadata";
import { marksFromFindings } from "@/lib/marks";
import { cn } from "@/lib/utils";

export const dynamicParams = false;

export function generateStaticParams() {
  return antiPatternIds.map((slug) => ({ slug }));
}

function find(slug: string) {
  return antiPatternIds.includes(slug as AntiPatternId) ? antiPatternById[slug as AntiPatternId] : null;
}

export async function generateMetadata({ params }: PageProps<"/anti-patterns/[slug]">): Promise<Metadata> {
  const pattern = find((await params).slug);
  if (!pattern) return {};
  return pageMetadata({ path: `/anti-patterns/${pattern.id}`, title: pattern.name, description: pattern.summary.replace(/`/g, "") });
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

export default async function AntiPatternPage({ params }: PageProps<"/anti-patterns/[slug]">) {
  const pattern = find((await params).slug);
  if (!pattern) notFound();

  const member = memberById[pattern.owner];
  const rulePath = `lib/rules/${pattern.owner}/${pattern.id}.ts`;
  const fileName = `${pattern.id}.${pattern.category === "React" ? "jsx" : "js"}`;
  // Only this anti-pattern: its findings in the example, and only its fixes.
  const onlyThis = { ...defaultSettings, disabled: antiPatternIds.filter((id) => id !== pattern.id) };
  const result = analyze(pattern.bad, { settings: onlyThis, fileName });
  const findings = result.ok ? result.findings : [];
  const fixed = pattern.autoFix ? await fixAll(pattern.bad, { settings: onlyThis, fileName }) : null;
  // Fixed by hand: the guide the detector shows for the example above.
  const guide = pattern.autoFix ? null : (findings.find((finding) => finding.guide)?.guide ?? null);

  const index = antiPatternIds.indexOf(pattern.id);
  const previous = index > 0 ? antiPatternById[antiPatternIds[index - 1]] : null;
  const next = index < antiPatternIds.length - 1 ? antiPatternById[antiPatternIds[index + 1]] : null;
  const siblings = antiPatterns.filter((item) => item.owner === pattern.owner && item.id !== pattern.id);

  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Container className="py-10 sm:py-12">
          <nav aria-label="Breadcrumb" className="font-mono text-xs text-muted-foreground">
            <Link href="/anti-patterns" className="hover:text-foreground">
              Anti-patterns
            </Link>
            <span className="px-1.5">/</span>
            <span className="text-foreground">{pattern.name}</span>
          </nav>

          <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
            <article className="min-w-0 space-y-10">
              <header>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{pattern.name}</h1>
                <p className="mt-4 max-w-2xl text-lg text-pretty text-muted-foreground">
                  <InlineCode text={pattern.summary} />
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                  <SeverityLabel severity={pattern.severity} />
                  <span className="font-mono text-xs text-muted-foreground">{pattern.category}</span>
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    {pattern.autoFix ? <WandSparkles className="size-3.5" /> : <Hand className="size-3.5" />}
                    {pattern.autoFix ? "Automatic fix" : "Fixed by hand"}
                  </span>
                </div>
              </header>

              <Block title="In code">
                <div className="grid gap-4">
                  <CodeBlock
                    code={pattern.bad}
                    marks={marksFromFindings(findings)}
                    tone="removed"
                    title={`With the anti-pattern · ${findings.length} ${findings.length === 1 ? "finding" : "findings"}`}
                    className="min-w-0"
                  />
                  <CodeBlock code={pattern.good} tone="added" title="Refactored" className="min-w-0" />
                </div>
              </Block>

              <Block title="Why it's a problem">
                <p className="max-w-2xl leading-relaxed text-pretty text-muted-foreground">
                  <InlineCode text={pattern.why} />
                </p>
              </Block>

              <Block title="How the detector finds it">
                <p className="max-w-2xl leading-relaxed text-pretty text-muted-foreground">
                  <InlineCode text={pattern.detection} />
                </p>
                <a
                  href={repoLink(rulePath)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground hover:text-foreground"
                >
                  <GitHubMark className="size-3.5" />
                  {rulePath}
                  <ArrowUpRight className="size-3.5" />
                  <span className="sr-only">(rule source code on GitHub, opens in a new tab)</span>
                </a>
              </Block>

              <Block title="How to fix it">
                <p className="max-w-2xl leading-relaxed text-pretty text-muted-foreground">
                  <InlineCode text={pattern.fix} />
                </p>
                <div className="max-w-2xl rounded-xl border bg-card p-4 text-sm">
                  <p className="flex items-center gap-2 font-medium">
                    {pattern.autoFix ? <WandSparkles className="size-4 text-primary" /> : <Hand className="size-4 text-muted-foreground" />}
                    {pattern.autoFix ? "The automatic fix" : "No automatic fix"}
                  </p>
                  <p className="mt-1.5 text-pretty text-muted-foreground">
                    {pattern.autoFix ? (
                      <InlineCode text={pattern.autoFix} />
                    ) : (
                      "Fixing it needs a design decision (what to split, rename or move), so the detector gives you a step-by-step guide written for your own code instead."
                    )}
                  </p>
                </div>
              </Block>

              {guide && (
                <Block title="Step by step">
                  <p className="max-w-2xl text-sm text-pretty text-muted-foreground">
                    <ListChecks className="mr-1.5 inline size-4 align-[-3px]" />
                    The guide the detector shows for the example above. With your own code, the steps use your names and line
                    numbers, and you can tick them off as you go.
                  </p>
                  <ol className="max-w-2xl">
                    {guide.steps.map((step, index) => (
                      <li key={step.title} className="relative flex gap-4 pb-7 last:pb-0">
                        {index < guide.steps.length - 1 && (
                          <span aria-hidden className="absolute top-8 bottom-1 left-3.5 w-px -translate-x-1/2 bg-border" />
                        )}
                        <span
                          aria-hidden
                          className="flex size-7 shrink-0 items-center justify-center rounded-full border bg-card font-mono text-xs text-muted-foreground"
                        >
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1 pt-0.5">
                          <h3 className="font-medium">
                            <span className="sr-only">Step {index + 1}: </span>
                            {step.title}
                          </h3>
                          <p className="mt-1 text-sm leading-relaxed text-pretty text-muted-foreground">
                            <InlineCode text={step.text} />
                          </p>
                          {step.code && <CodeBlock code={step.code} numbers={false} className="mt-3" />}
                        </div>
                      </li>
                    ))}
                  </ol>
                </Block>
              )}

              {fixed && fixed.code !== pattern.bad && (
                <Block title="What the automatic fix produces">
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    The example above after Fix all, with only this anti-pattern switched on.
                  </p>
                  <CodeBlock code={fixed.code} tone="added" title={`After Fix all · ${fixed.applied} ${fixed.applied === 1 ? "fix" : "fixes"}`} />
                </Block>
              )}

              <p className="border-t pt-6 text-xs text-muted-foreground">Source: {pattern.source}</p>
            </article>

            <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
              <div className="rounded-xl border bg-card p-5">
                <p className="text-sm font-semibold">Try it</p>
                <p className="mt-1 text-sm text-muted-foreground">Open this example in the detector and fix it yourself.</p>
                <Link href={`/detector?example=${pattern.id}`} className={cn(buttonVariants(), "mt-4 w-full")}>
                  Open in the detector
                  <ArrowRight data-icon="inline-end" />
                </Link>
              </div>
              <div className="rounded-xl border bg-card p-5">
                <div className="flex items-center gap-3">
                  <MemberAvatar member={member} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{member.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{member.focus}</p>
                  </div>
                </div>
                <p className="mt-4 text-xs font-medium text-muted-foreground">More from {member.name.split(" ")[0]}</p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {siblings.map((item) => (
                    <li key={item.id}>
                      <Link href={`/anti-patterns/${item.id}`} className="group inline-flex items-center gap-1 hover:underline">
                        {item.name}
                        <ArrowUpRight className="size-3.5 text-muted-foreground group-hover:text-foreground" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>

          <nav aria-label="More anti-patterns" className="mt-12 grid gap-4 border-t pt-8 sm:grid-cols-2">
            {previous ? (
              <Link href={`/anti-patterns/${previous.id}`} className="group rounded-xl border p-4 transition-colors hover:bg-muted/50">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ArrowLeft className="size-3.5" />
                  Previous
                </span>
                <span className="mt-1 block font-medium">{previous.name}</span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link href={`/anti-patterns/${next.id}`} className="group rounded-xl border p-4 text-right transition-colors hover:bg-muted/50">
                <span className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
                  Next
                  <ArrowRight className="size-3.5" />
                </span>
                <span className="mt-1 block font-medium">{next.name}</span>
              </Link>
            )}
          </nav>
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}
