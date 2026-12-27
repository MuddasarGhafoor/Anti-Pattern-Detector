import { canFix } from "@/lib/edition";

/** Names and wording used across the site. Change them here. */
export const site = {
  name: "Anti-Pattern Detector",
  shortName: "APD",
  /** Home page title and the default title of link previews. */
  title: canFix
    ? "Anti-Pattern Detector: Find and Fix JavaScript and React Anti-Patterns"
    : "Anti-Pattern Detector: Find Anti-Patterns in JavaScript and React Code",
  description: canFix
    ? "Paste or upload JavaScript and React code to find 20 anti-patterns from research papers, and refactor every one of them automatically."
    : "Paste or upload JavaScript and React code to find 20 anti-patterns from research papers, and see where they are and why they hurt.",
  /** Alt text of the link-preview image (public/preview-*.png). */
  previewAlt: canFix
    ? "Anti-Pattern Detector: find and fix 20 JavaScript and React anti-patterns"
    : "Anti-Pattern Detector: find 20 anti-patterns in JavaScript and React code",
  course: "Software Re-engineering",
  university: "COMSATS University Islamabad, Lahore Campus",
  /** The assignment this version was made for. */
  assignment: canFix ? "Assignment 4" : "Assignment 3",
  /** The live site on Vercel (also the fallback address in lib/site-url.ts). */
  url: "https://anti-pattern-detector.vercel.app",
  /** The source code, linked from the GitHub icon in the header and from each rule. */
  repoUrl: "https://github.com/MuddasarGhafoor/Anti-Pattern-Detector",
};

/** A file or folder in the repository's main branch on GitHub. */
export function repoLink(path: string, kind: "file" | "folder" = "file") {
  return `${site.repoUrl}/${kind === "file" ? "blob" : "tree"}/main/${path}`;
}
