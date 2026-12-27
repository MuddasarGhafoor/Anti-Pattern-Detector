import type { Metadata } from "next";
import { Container } from "@/components/container";
import { ReportLoader } from "@/components/report/report-loader";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { canFix } from "@/lib/edition";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = {
  ...pageMetadata({
    path: "/report",
    title: "Report",
    description: `The quality of the code in the detector: score, findings by severity and member, and history${canFix ? " of the automatic fixes" : ""}.`,
  }),
  // Each visitor's report is built from their own browser, so there's nothing to index.
  robots: { index: false },
};

export default function ReportPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <Container className="py-10 sm:py-12">
          <ReportLoader />
        </Container>
      </main>
      <SiteFooter />
    </>
  );
}
