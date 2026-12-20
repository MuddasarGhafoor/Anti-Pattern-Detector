import { Container } from "@/components/container";
import { cn } from "@/lib/utils";

type SectionProps = {
  id?: string;
  eyebrow?: string;
  title?: string;
  intro?: string;
  className?: string;
  children: React.ReactNode;
};

/** A landing page section with the same width, padding and heading style everywhere. */
export function Section({ id, eyebrow, title, intro, className, children }: SectionProps) {
  return (
    <section id={id} className={cn("scroll-mt-16 border-t", className)}>
      <Container className="py-16 sm:py-24">
        {title && <SectionHeading eyebrow={eyebrow} title={title} intro={intro} />}
        <div className={cn(title && "mt-12")}>{children}</div>
      </Container>
    </section>
  );
}

/** Small monospace label, then the heading and an optional intro. */
export function SectionHeading({ eyebrow, title, intro }: { eyebrow?: string; title: string; intro?: string }) {
  return (
    <div className="max-w-2xl">
      {eyebrow && <p className="mb-3 font-mono text-xs text-muted-foreground">{eyebrow}</p>}
      <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h2>
      {intro && <p className="mt-4 text-pretty text-muted-foreground">{intro}</p>}
    </div>
  );
}
