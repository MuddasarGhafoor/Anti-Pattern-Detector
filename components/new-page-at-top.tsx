"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * A page opened from a link starts at the very top. Back and Forward still return to the old
 * place, and links to a #section still go to it. Lives in the root layout, inside <Suspense>.
 */
export function NewPageAtTop() {
  const pathname = usePathname();
  const lastPath = useRef(pathname);
  const historyPath = useRef<string | null>(null);

  // Notes that the visitor pressed Back or Forward. The page can already have changed when
  // "popstate" arrives, so the earlier "navigate" event is used where the browser has it.
  useEffect(() => {
    const onNavigate = (event: Event) => {
      const { navigationType, destination } = event as Event & {
        navigationType: string;
        destination: { url: string };
      };
      if (navigationType === "traverse") historyPath.current = new URL(destination.url).pathname;
      // Not on "replace": Next.js does that right after a Back, before the page is shown.
      if (navigationType === "push") historyPath.current = null;
    };
    const onPopState = () => {
      if (window.location.pathname !== lastPath.current) historyPath.current = window.location.pathname;
    };

    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener("navigate", onNavigate);
    window.addEventListener("popstate", onPopState, { capture: true });
    return () => {
      navigation?.removeEventListener("navigate", onNavigate);
      window.removeEventListener("popstate", onPopState, { capture: true });
    };
  }, []);

  useEffect(() => {
    if (pathname === lastPath.current) return;
    lastPath.current = pathname;

    const fromHistory = historyPath.current === pathname;
    historyPath.current = null;
    if (fromHistory || window.location.hash) return;

    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}
