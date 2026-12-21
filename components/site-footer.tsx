import Link from "next/link";
import { Container } from "@/components/container";
import { Logo } from "@/components/logo";
import { site } from "@/content/site";
import { footerLinks } from "@/lib/nav";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <Container className="flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Logo />
          <p className="text-sm text-muted-foreground">
            {site.course} group project · {site.university}
          </p>
        </div>
        <nav aria-label="Footer" className="flex gap-6 text-sm">
          {footerLinks.map((link) => (
            <Link key={link.href} href={link.href} className="text-muted-foreground transition-colors hover:text-foreground">
              {link.label}
            </Link>
          ))}
        </nav>
      </Container>
    </footer>
  );
}
