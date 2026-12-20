export type MemberId = "muddasar" | "nafeesa" | "abeera" | "daniyal";

export type Member = {
  id: MemberId;
  name: string;
  /** Roll number on the course list. */
  rollNumber: number;
  focus: "JavaScript" | "React";
  initials: string;
  github?: string;
};

/** Group members in the order of the course list. */
export const team: Member[] = [
  {
    id: "muddasar",
    name: "Muddasar Ali Ghafoor",
    rollNumber: 62,
    focus: "JavaScript",
    initials: "MA",
    github: "https://github.com/MuddasarGhafoor",
  },
  { id: "nafeesa", name: "Nafeesa Mushtaq", rollNumber: 96, focus: "React", initials: "NM" },
  { id: "abeera", name: "Abeera", rollNumber: 4, focus: "React", initials: "AB" },
  { id: "daniyal", name: "Muhammad Daniyal Aslam", rollNumber: 143, focus: "JavaScript", initials: "DA" },
];

export const memberById = Object.fromEntries(team.map((member) => [member.id, member])) as Record<MemberId, Member>;
