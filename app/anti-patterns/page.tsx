import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ListChecks, WandSparkles } from "lucide-react";
import { Container } from "@/components/container";
import { InlineCode } from "@/components/inline-code";
import { MemberAvatar } from "@/components/member-avatar";
import { SeverityLabel } from "@/components/severity";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { antiPatterns } from "@/content/anti-patterns";
import { team } from "@/content/team";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  path: "/anti-patterns",
  title: "Anti-patterns",
  description: "The 20 JavaScript and React anti-patterns the detector finds, with examples, explanations and fixes.",
});

const fixable = antiPatterns.filter((pattern) => pattern.autoFix).length;

export default function AntiPatternsPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Container className="py-10 sm:py-12">
          <p className="font-mono text-xs text-muted-foreground">Catalog</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">The 20 anti-patterns</h1>
          <p className="mt-4 max-w-2xl text-pretty text-muted-foreground">
            Five per group member. Each page shows the anti-pattern in code, why it hurts, how the detector finds it and
            how to refactor it. {fixable} of them can be fixed automatically, and the other {antiPatterns.length - fixable} come
            with a step-by-step guide.
          </p>
          <nav aria-label="Members" className="mt-8 flex flex-wrap gap-2">
            {team.map((member) => (
              <a
                key={member.id}
                href={`#${member.id}`}
                className="inline-flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-sm transition-colors hover:bg-muted"
              >
                <MemberAvatar member={member} className="size-6 text-[10px]" />
                {member.name}
              </a>
            ))}
          </nav>
        </Container>

        {team.map((member) => (
          <section key={member.id} id={member.id} className="scroll-mt-16 border-t">
            <Container className="grid gap-8 py-10 sm:py-12 lg:grid-cols-[16rem_1fr] lg:gap-12">
              <div className="lg:sticky lg:top-24 lg:self-start">
                <div className="flex items-center gap-3 lg:flex-col lg:items-start">
                  <MemberAvatar member={member} className="size-11 text-sm" />
                  <div>
                    <h2 className="font-semibold">{member.name}</h2>
                    <p className="font-mono text-xs text-muted-foreground">
                      {member.rollNumber} · {member.focus}
                    </p>
                  </div>
                </div>
              </div>
              <ul className="grid gap-4 sm:grid-cols-2">
                {antiPatterns
                  .filter((pattern) => pattern.owner === member.id)
                  .map((pattern) => (
                    <li key={pattern.id}>
                      <Link
                        href={`/anti-patterns/${pattern.id}`}
                        className="group flex h-full flex-col rounded-xl border bg-card p-5 transition-colors outline-none hover:border-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className="font-semibold">{pattern.name}</span>
                          <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
                        </span>
                        <span className="mt-2 flex-1 text-sm text-pretty text-muted-foreground">
                          <InlineCode text={pattern.summary} />
                        </span>
                        <span className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
                          <SeverityLabel severity={pattern.severity} />
                          <span className="font-mono text-xs text-muted-foreground">{pattern.category}</span>
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            {pattern.autoFix ? <WandSparkles className="size-3.5" /> : <ListChecks className="size-3.5" />}
                            {pattern.autoFix ? "Auto-fix" : "Guide"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </Container>
          </section>
        ))}
      </main>
      <SiteFooter />
    </>
  );
}
