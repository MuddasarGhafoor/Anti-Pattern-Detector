"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder with the report's layout while it loads. */
function ReportSkeleton() {
  return (
    <div className="space-y-8" aria-hidden>
      <span className="sr-only">Loading the report…</span>
      <div className="space-y-3">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    </div>
  );
}

// The report reads the code and its history from localStorage and runs the detector, so it
// only renders in the browser.
const ReportView = dynamic(() => import("@/components/report/report-view").then((module) => module.ReportView), {
  ssr: false,
  loading: () => <ReportSkeleton />,
});

export function ReportLoader() {
  return <ReportView />;
}
