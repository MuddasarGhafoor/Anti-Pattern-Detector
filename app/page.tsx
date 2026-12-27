import type { Metadata } from "next";
import { DetectorLoader } from "@/components/detector/detector-loader";
import { SiteHeader } from "@/components/site-header";
import { site } from "@/content/site";

// The title, description and link preview come from the root layout.
export const metadata: Metadata = { alternates: { canonical: "/" } };

/** The home page is the tool itself. */
export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 flex-col">
        <h1 className="sr-only">{site.title}</h1>
        <DetectorLoader />
      </main>
    </>
  );
}
