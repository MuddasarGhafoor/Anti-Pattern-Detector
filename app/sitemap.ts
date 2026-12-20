import type { MetadataRoute } from "next";
import { antiPatterns } from "@/content/anti-patterns";
import { siteUrl } from "@/lib/site-url";

/** Every page: home, the detector, the catalog and each anti-pattern, and the team page. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    { path: "", priority: 1 },
    { path: "/detector", priority: 0.9 },
    { path: "/anti-patterns", priority: 0.8 },
    ...antiPatterns.map((pattern) => ({ path: `/anti-patterns/${pattern.id}`, priority: 0.6 })),
    { path: "/team", priority: 0.5 },
  ];
  return pages.map((page) => ({ url: `${siteUrl}${page.path}`, changeFrequency: "monthly", priority: page.priority }));
}
