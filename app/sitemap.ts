import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

/** Both pages: the detector and the guide. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${siteUrl}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${siteUrl}/guide`, changeFrequency: "monthly", priority: 0.8 },
  ];
}
