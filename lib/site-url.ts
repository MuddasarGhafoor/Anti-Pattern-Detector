/**
 * The site's public address, used for link previews, canonical links, the sitemap and robots.txt.
 * On Vercel the production domain is picked up automatically; set NEXT_PUBLIC_SITE_URL to override it
 * (for example once a custom domain is connected). Locally it falls back to localhost.
 */
function resolveSiteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

export const siteUrl = resolveSiteUrl();
