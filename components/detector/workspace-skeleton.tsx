import { Skeleton } from "@/components/ui/skeleton";

const lineWidths = [46, 0, 62, 38, 70, 55, 0, 41, 66, 59, 33, 0, 72, 48, 64, 28, 52, 0, 44, 60];

/** Placeholder with the workspace's layout while the editor's code loads (no layout shift). */
export function WorkspaceSkeleton() {
  return (
    <div className="flex flex-1 flex-col lg:grid lg:h-[calc(100dvh-4rem-1px)] lg:flex-none lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)] lg:grid-rows-1">
      <div className="flex min-h-0 flex-col border-b lg:border-r lg:border-b-0">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="ml-auto h-8 w-36" />
        </div>
        <div className="h-[60dvh] min-h-0 space-y-2.5 overflow-hidden bg-code p-4 pl-14 lg:h-auto lg:flex-1" aria-hidden>
          {lineWidths.map((width, index) => (
            <Skeleton key={index} className="h-3.5" style={{ width: width ? `${width}%` : 0 }} />
          ))}
        </div>
        <div className="h-9 shrink-0 border-t" />
      </div>
      <div className="space-y-3 p-4">
        <span className="sr-only">Loading the detector…</span>
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-7 w-full" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
    </div>
  );
}
