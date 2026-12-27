/** The research papers the anti-patterns and their solutions come from. */
export type Paper = {
  id: "drasync" | "reactor" | "security";
  title: string;
  authors: string;
  /** Where it was published. */
  venue: string;
  year: number;
  url: string;
  /** What the paper is about, and what we took from it. */
  about: string;
};

export const papers: Paper[] = [
  {
    id: "drasync",
    title: "DrAsync: Identifying and Visualizing Anti-Patterns in Asynchronous JavaScript",
    authors: "Alexi Turcotte, Michael D. Shah, Mark W. Aldrich and Frank Tip",
    venue: "International Conference on Software Engineering (ICSE)",
    year: 2022,
    url: "https://doi.org/10.1145/3510003.3510097",
    about: "Eight anti-patterns in code with promises and async/await, each with a refactoring. We cover all eight.",
  },
  {
    id: "reactor",
    title: "Remediating Superfluous Re-Rendering in React Applications",
    authors: "Khalili, Gokhale, Turcotte, Xu and Tip",
    venue: "International Conference on Software Engineering (ICSE)",
    year: 2026,
    url: "https://doi.org/10.1145/3744916.3773235",
    about: "Five anti-patterns that make React render more than it has to, with the rewrites that remove them. We cover all five.",
  },
  {
    id: "security",
    title: "Characterizing JavaScript Security Code Smells",
    authors: "Kambhampati, Mohammed and Milani Fard",
    venue: "arXiv:2411.19358 (preprint)",
    year: 2024,
    url: "https://arxiv.org/abs/2411.19358",
    about: "24 security code smells in JavaScript, with advice for each. We cover the seven with a solution that can be applied automatically.",
  },
];

export const paperById = Object.fromEntries(papers.map((paper) => [paper.id, paper])) as Record<Paper["id"], Paper>;
