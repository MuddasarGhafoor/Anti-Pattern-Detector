"use client";

import dynamic from "next/dynamic";
import { WorkspaceSkeleton } from "@/components/detector/workspace-skeleton";

// The workspace runs only in the browser: the code editor and Babel are large, and the code
// and settings are restored from localStorage.
const DetectorWorkspace = dynamic(
  () => import("@/components/detector/detector-workspace").then((module) => module.DetectorWorkspace),
  { ssr: false, loading: () => <WorkspaceSkeleton /> },
);

export function DetectorLoader() {
  return <DetectorWorkspace />;
}
