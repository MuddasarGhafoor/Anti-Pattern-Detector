import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CodeBlock } from "@/components/code/code-block";
import { GitHubMark } from "@/components/github-mark";
import { InlineCode } from "@/components/inline-code";
import { buttonVariants } from "@/components/ui/button";
import { antiPatternIds, type AntiPattern } from "@/content/anti-patterns";
import { paperById } from "@/content/papers";
import { repoLink } from "@/content/site";
import { analyze } from "@/lib/detector/analyze";
import { defaultSettings } from "@/lib/detector/settings";
import { marksFromFindings } from "@/lib/marks";

/** A link to the file on GitHub. */
function SourceLink({ path, children }: { path: string; children: React.ReactNode }) {
  return (
    <a
      href={repoLink(path)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
    >
      <GitHubMark className="size-3.5" />
      {children}
      <span className="sr-only">(on GitHub, opens in a new tab)</span>
    </a>
  );
}

/** Everything about one anti-pattern: an example checked by the real rule, the explanations and the links. */
export function PatternDetails({ pattern }: { pattern: AntiPattern }) {
  const paper = paperById[pattern.paper];
  const fileName = `${pattern.id}.${pattern.category === "React" ? "jsx" : "js"}`;
  // Only this anti-pattern: its findings in the example.
  const onlyThis = { ...defaultSettings, disabled: antiPatternIds.filter((id) => id !== pattern.id) };
  const result = analyze(pattern.example, { settings: onlyThis, fileName });
  const findings = result.ok ? result.findings : [];

  const texts = [
    { title: "Why it's a problem", text: pattern.why },
    { title: "How it's found", text: pattern.detection },
  ];

  return (
    <div className="space-y-6">
      <CodeBlock
        code={pattern.example}
        marks={marksFromFindings(findings)}
        tone="removed"
        title={`Example · ${findings.length} ${findings.length === 1 ? "finding" : "findings"}`}
        className="min-w-0"
      />

      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        {texts.map(({ title, text }) => (
          <section key={title}>
            <h4 className="text-sm font-semibold">{title}</h4>
            <p className="mt-1.5 text-sm leading-relaxed text-pretty text-muted-foreground">
              <InlineCode text={text} />
            </p>
          </section>
        ))}
      </div>

      <p className="text-xs text-pretty text-muted-foreground">
        From{" "}
        <a href={paper.url} target="_blank" rel="noopener noreferrer" className="text-foreground underline underline-offset-2">
          {paper.title}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        , {paper.year}. The paper calls it “{pattern.paperName}”.
      </p>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t pt-4 text-xs">
        <Link href={`/?example=${pattern.id}`} className={buttonVariants({ size: "sm" })}>
          Try the example
          <ArrowRight data-icon="inline-end" />
        </Link>
        <SourceLink path={`lib/rules/${pattern.owner}/${pattern.id}.ts`}>Detection code</SourceLink>
      </div>
    </div>
  );
}
