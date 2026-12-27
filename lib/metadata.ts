import type { Metadata } from "next";
import { site } from "@/content/site";
import { canFix } from "@/lib/edition";

/** The link-preview card: a picture in public/, one for each version of the site. */
export const previewImage = { url: canFix ? "/preview-refactor.png" : "/preview-detect.png", width: 1200, height: 630, alt: site.previewAlt };

/**
 * Metadata for one page. Next.js replaces (doesn't merge) the layout's openGraph and twitter
 * objects, so each page sets every field its link preview needs, the image included.
 */
export function pageMetadata({ path, title, description }: { path: string; title: string; description: string }): Metadata {
  const fullTitle = `${title} · ${site.name}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: "en_PK",
      url: path,
      title: fullTitle,
      description,
      images: [previewImage],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [previewImage.url] },
  };
}
