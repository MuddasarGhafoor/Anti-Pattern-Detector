import { site } from "@/content/site";

/**
 * The site's public address, used for link previews, canonical links, the sitemap and robots.txt.
 * On Vercel the production domain is picked up automatically; set NEXT_PUBLIC_SITE_URL to override it
 * (for example once a custom domain is connected). Anywhere else it falls back to the live site.
 */
function resolveSiteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return site.url;
}

export const siteUrl = resolveSiteUrl();
