import type { Metadata } from "next";
import { DetectorLoader } from "@/components/detector/detector-loader";
import { SiteHeader } from "@/components/site-header";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  path: "/detector",
  title: "Detector",
  description: "Paste or upload JavaScript and React code to find 20 anti-patterns and fix them with one click.",
});

export default function DetectorPage() {
  return (
    <>
      <SiteHeader wide cta={false} />
      <main className="flex flex-1 flex-col">
        <h1 className="sr-only">Anti-pattern detector</h1>
        <DetectorLoader />
      </main>
    </>
  );
}
