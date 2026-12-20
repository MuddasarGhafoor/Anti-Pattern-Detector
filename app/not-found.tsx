import Link from "next/link";
import { Container } from "@/components/container";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 items-center">
        <Container className="py-24 text-center">
          <p className="font-mono text-sm text-muted-foreground">404</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">This page doesn&apos;t exist</h1>
          <p className="mt-3 text-muted-foreground">The link may be old, or the address has a typo.</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              Home
            </Link>
            <Link href="/detector" className={cn(buttonVariants())}>
              Open the detector
            </Link>
          </div>
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}
