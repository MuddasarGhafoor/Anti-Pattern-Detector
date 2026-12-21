/** Section links on the left of the header (and in the phone menu). */
export const navLinks = [
  { href: "/detector", label: "Detector" },
  { href: "/anti-patterns", label: "Anti-patterns" },
  { href: "/report", label: "Report" },
] as const;

/** The team page: an icon on the right of the header, next to GitHub and the theme toggle. */
export const teamLink = { href: "/team", label: "Team" } as const;

/** Footer links: the sections plus the team page. */
export const footerLinks = [...navLinks, teamLink] as const;
