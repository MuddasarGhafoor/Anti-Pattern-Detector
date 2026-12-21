/** Names and wording used across the site. Change them here. */
export const site = {
  name: "Anti-Pattern Detector",
  shortName: "APD",
  /** Home page title and the default title of link previews. */
  title: "Anti-Pattern Detector: Find and Fix JavaScript and React Anti-Patterns",
  description:
    "Paste or upload JavaScript and React code to find 20 common anti-patterns, see why they hurt, and refactor them with one click.",
  /** Alt text of the link-preview image (keep it the same as app/opengraph-image.alt.txt). */
  previewAlt: "Anti-Pattern Detector: find and fix 20 JavaScript and React anti-patterns",
  course: "Software Re-engineering",
  university: "COMSATS University Islamabad, Lahore Campus",
  /** The live site on Vercel (also the fallback address in lib/site-url.ts). */
  url: "https://anti-pattern-detector.vercel.app",
  /** The source code, linked from the GitHub icon in the header and from each rule. */
  repoUrl: "https://github.com/MuddasarGhafoor/Anti-Pattern-Detector",
};

/** A file or folder in the repository's main branch on GitHub. */
export function repoLink(path: string, kind: "file" | "folder" = "file") {
  return `${site.repoUrl}/${kind === "file" ? "blob" : "tree"}/main/${path}`;
}
