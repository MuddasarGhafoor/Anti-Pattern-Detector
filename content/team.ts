export type MemberId = "muddasar" | "nafeesa" | "abeera" | "daniyal";

export type Member = {
  id: MemberId;
  name: string;
  /** Roll number on the course list, like SP24-BSE-062. */
  rollNumber: string;
  focus: "Async" | "React" | "Security" | "Async and Security";
  initials: string;
  github?: string;
  linkedin?: string;
};

/** Group members in the order of the course list. */
export const team: Member[] = [
  {
    id: "muddasar",
    name: "Muddasar Ali Ghafoor",
    rollNumber: "SP24-BSE-062",
    focus: "Async",
    initials: "MA",
    github: "https://github.com/MuddasarGhafoor",
    linkedin: "https://www.linkedin.com/in/muddasar-ali-ghafoor/",
  },
  {
    id: "nafeesa",
    name: "Nafeesa Mushtaq",
    rollNumber: "SP24-BSE-096",
    focus: "React",
    initials: "NM",
    github: "https://github.com/Nafeesa-Mushtaq",
    linkedin: "https://www.linkedin.com/in/nafeesa-mushtaq-182abb350/",
  },
  {
    id: "abeera",
    name: "Abeera",
    rollNumber: "SP24-BSE-004",
    focus: "Security",
    initials: "AB",
    github: "https://github.com/abeera-devhub",
    linkedin: "https://www.linkedin.com/in/abeera-mustafa-87b50b41a/",
  },
  {
    id: "daniyal",
    name: "Muhammad Daniyal Aslam",
    rollNumber: "SP24-BSE-143",
    focus: "Async and Security",
    initials: "DA",
    github: "https://github.com/danyalaslam43",
    linkedin: "https://www.linkedin.com/in/danyalaslam43/",
  },
];

export const memberById = Object.fromEntries(team.map((member) => [member.id, member])) as Record<MemberId, Member>;
