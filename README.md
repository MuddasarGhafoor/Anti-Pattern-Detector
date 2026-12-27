<div align="center">

<img src="app/icon.svg" alt="Anti-Pattern Detector logo" width="96" />

# Anti-Pattern Detector

**Find the anti-patterns in your JavaScript and React code.**

Paste code or upload a file to see every place it uses one of 20 anti-patterns from research papers, and why each one hurts. A Software Re-engineering group project at COMSATS University Islamabad, Lahore Campus.

[![Live Demo](https://img.shields.io/badge/Live_Demo-anti--pattern--detector.vercel.app-3D63C9?style=for-the-badge&logo=vercel&logoColor=white)](https://anti-pattern-detector.vercel.app/)

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Babel](https://img.shields.io/badge/Parser-Babel_8-F9DC3E?logo=babel&logoColor=black)
![CodeMirror](https://img.shields.io/badge/Editor-CodeMirror_6-D30707)
![Runs in the browser](https://img.shields.io/badge/backend-none_needed-0d9488)
![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000000?logo=vercel&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-3D63C9)](LICENSE)

</div>

<p align="center">
  <img src="docs/screenshots/detector.png" alt="The detector: code with underlined findings on the left, and the findings grouped by member on the right" width="100%" />
</p>

| Guide | Research papers |
| :---: | :---: |
| ![The guide: the members, each with their five anti-patterns](docs/screenshots/guide.png) | ![The three research papers with the anti-patterns from each](docs/screenshots/papers.png) |
| **An anti-pattern in the guide (dark mode)** | **The detector (dark mode)** |
| ![Use of Weak Cryptography opened in the guide, with the findings marked in the example](docs/screenshots/pattern-dark.png) | ![The detector with a React example](docs/screenshots/detector-dark.png) |

## Table of contents

- [About](#about)
- [Two assignments](#two-assignments)
- [The papers](#the-papers)
- [The 20 anti-patterns](#the-20-anti-patterns)
- [What's inside](#whats-inside)
- [Getting started](#getting-started)
- [How it's built](#how-its-built)
- [Adding or changing a rule](#adding-or-changing-a-rule)
- [Testing](#testing)
- [Deployment](#deployment)
- [Limits](#limits)
- [Team](#team)
- [License](#license)

## About

The tool parses JavaScript, JSX, TypeScript or TSX into a syntax tree with Babel, runs one rule per anti-pattern, marks every finding in the editor and explains it.

Everything runs in the browser. The code never leaves the page: there is no server, no database and no sign-in.

## Two assignments

The course asks for two submissions, each with its own site and repository. This one is Assignment 3.

| | [Anti-Pattern Detector](https://github.com/MuddasarGhafoor/Anti-Pattern-Detector) | [Anti-Pattern Fixer](https://github.com/MuddasarGhafoor/Anti-Pattern-Fixer) |
| --- | --- | --- |
| Assignment | 3: detection | 4: automatic fixing |
| Live site | [anti-pattern-detector.vercel.app](https://anti-pattern-detector.vercel.app/) | [anti-pattern-fixer.vercel.app](https://anti-pattern-fixer.vercel.app/) |
| Finds the 20 anti-patterns | Yes | Yes |
| Fixes them, one at a time or all at once | No | Yes |

Both have the same 20 rules in `lib/rules`, so they find the same things in the same code.

## The papers

Every anti-pattern comes from one of these papers.

1. Alexi Turcotte, Michael D. Shah, Mark W. Aldrich and Frank Tip, [“DrAsync: Identifying and Visualizing Anti-Patterns in Asynchronous JavaScript”](https://doi.org/10.1145/3510003.3510097), ICSE 2022. We cover all eight of its anti-patterns.
2. Khalili, Gokhale, Turcotte, Xu and Tip, [“Remediating Superfluous Re-Rendering in React Applications”](https://doi.org/10.1145/3744916.3773235), ICSE 2026. We cover all five of its anti-patterns.
3. Kambhampati, Mohammed and Milani Fard, [“Characterizing JavaScript Security Code Smells”](https://arxiv.org/abs/2411.19358), arXiv:2411.19358, 2024 (a preprint). We cover seven of its 24 smells.

## The 20 anti-patterns

The names link to the detection rules. The [guide](https://anti-pattern-detector.vercel.app/guide) on the site explains each one, with an example, why it's a problem and how it's found.

| # | Anti-pattern | Member | Severity | Paper |
| ---: | --- | --- | --- | :---: |
| 1 | [Async Function Without Await](lib/rules/muddasar/async-function-no-await.ts) | Muddasar Ali Ghafoor | Low | [1] |
| 2 | [Awaited Return in Async Function](lib/rules/muddasar/async-function-awaited-return.ts) | Muddasar Ali Ghafoor | Low | [1] |
| 3 | [Loop Over Array With Await](lib/rules/muddasar/loop-over-array-with-await.ts) | Muddasar Ali Ghafoor | High | [1] |
| 4 | [Promise.resolve().then()](lib/rules/muddasar/promise-resolve-then.ts) | Muddasar Ali Ghafoor | Low | [1] |
| 5 | [Promise Executor With One Outcome](lib/rules/muddasar/executor-one-arg-used.ts) | Muddasar Ali Ghafoor | Medium | [1] |
| 6 | [Controlled Component](lib/rules/nafeesa/controlled-component.ts) | Nafeesa Mushtaq | Medium | [2] |
| 7 | [State That Does Not Affect the UI](lib/rules/nafeesa/state-not-affecting-ui.ts) | Nafeesa Mushtaq | Medium | [2] |
| 8 | [Propless Child Component](lib/rules/nafeesa/propless-child-component.ts) | Nafeesa Mushtaq | Medium | [2] |
| 9 | [Child With Object or Array Prop](lib/rules/nafeesa/child-with-object-or-array-prop.ts) | Nafeesa Mushtaq | Medium | [2] |
| 10 | [Child With Function Prop](lib/rules/nafeesa/child-with-function-prop.ts) | Nafeesa Mushtaq | Medium | [2] |
| 11 | [Hard-coded Sensitive Information](lib/rules/abeera/hard-coded-sensitive-information.ts) | Abeera | High | [3] |
| 12 | [Insecure DOM Manipulation](lib/rules/abeera/insecure-dom-manipulation.ts) | Abeera | High | [3] |
| 13 | [Unverified Cross-Origin Communication](lib/rules/abeera/unverified-cross-origin-communication.ts) | Abeera | High | [3] |
| 14 | [Unprotected Cookies](lib/rules/abeera/unprotected-cookies.ts) | Abeera | Medium | [3] |
| 15 | [Logging Sensitive Information](lib/rules/abeera/logging-sensitive-information.ts) | Abeera | High | [3] |
| 16 | [Reaction Returns a Promise](lib/rules/daniyal/reaction-returns-promise.ts) | Muhammad Daniyal Aslam | Low | [1] |
| 17 | [Custom Promisification](lib/rules/daniyal/custom-promisification.ts) | Muhammad Daniyal Aslam | Medium | [1] |
| 18 | [Explicit Promise Constructor](lib/rules/daniyal/explicit-promise-constructor.ts) | Muhammad Daniyal Aslam | Medium | [1] |
| 19 | [JSON Injection](lib/rules/daniyal/json-injection.ts) | Muhammad Daniyal Aslam | High | [3] |
| 20 | [Use of Weak Cryptography](lib/rules/daniyal/weak-cryptography.ts) | Muhammad Daniyal Aslam | High | [3] |

Severity: high is for security holes and slow loops, medium for wasted work and smaller risks, low for a small extra step.

## What's inside

### Findings

- Paste code, upload a file or drop one on the editor (`.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, up to 512 KB).
- Findings are underlined in the editor with a message on hover, and listed in a panel grouped by member and anti-pattern, with their severity and a link to its explanation in the guide.
- Filter the list by member, turn single anti-patterns off, and copy all findings as Markdown.
- Ready-made examples: a file with something from every member, one file per member with all five of their anti-patterns, a clean file, and one example for each of the 20 anti-patterns.

### Guide

The [guide](https://anti-pattern-detector.vercel.app/guide) has everything about the project on one page:

- the four members, with their profiles and their five anti-patterns
- each anti-pattern with an example checked by the real rule, why it's a problem and how it's found
- the three research papers, with links and the anti-patterns that come from each
- both assignments

The button in the header opens the fixer in a new tab.

## Getting started

You need [Node.js](https://nodejs.org/) 22 or later and [pnpm](https://pnpm.io/) (`corepack enable` sets it up).

```bash
git clone https://github.com/MuddasarGhafoor/Anti-Pattern-Detector.git
cd Anti-Pattern-Detector
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). No environment variables are needed.

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the development server |
| `pnpm build` | Create a production build (every page is static) |
| `pnpm start` | Serve the last build |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Generate the route types and check types without building |
| `pnpm test` | Run the tests |
| `pnpm clean` | Delete `.next` |

[`/?example=tour`](https://anti-pattern-detector.vercel.app/?example=tour) opens an example straight away. Instead of `tour`, use `clean`, a member (`muddasar`, `nafeesa`, `abeera`, `daniyal`) or any anti-pattern's id, like `loop-over-array-with-await`.

## How it's built

```mermaid
flowchart LR
    code[Your code] --> parse[Babel parser<br/>syntax tree and scopes]
    parse --> rules[20 rules<br/>lib/rules]
    rules --> findings[Findings]
    findings --> ui[Editor marks,<br/>list of findings]
```

1. **Parse** (`lib/detector/parse.ts`): Babel reads the code. Small syntax problems are shown as warnings; a real syntax error is shown at its line.
2. **Detect** (`lib/rules/`): each rule walks the syntax tree and returns hits: a message, a range and a `target`, what the rule learned about that code.
3. **Show** (`components/detector/`): the findings are marked in the editor and listed by member.

| Layer | Technology |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router, static pages), React 19, TypeScript (strict) |
| Analysis | [Babel 8](https://babeljs.io) (`@babel/parser`, `@babel/traverse`, `@babel/types`) |
| Editor | [CodeMirror 6](https://codemirror.net) |
| UI | [Tailwind CSS v4](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com) on Base UI, [lucide](https://lucide.dev) icons, [Sonner](https://sonner.emilkowal.ski) |
| Tests | Node's test runner through [tsx](https://tsx.is) |

```text
app/                       # Two pages: the detector (home) and the guide
components/                # The detector, the guide, code blocks, shared UI
content/
├── anti-patterns.ts       # The 20 anti-patterns: text, examples and their paper
├── papers.ts              # The three papers
├── samples.ts             # Example files for the detector
└── team.ts, site.ts
lib/
├── detector/              # The engine: parse, analyze, helpers for promises and React, findings as Markdown
└── rules/<member>/        # One detection rule per anti-pattern
tests/
├── cases/*.txt            # About 150 small pieces of code with what should be found
└── *.test.ts
```

## Adding or changing a rule

Each member's rules live in their own folder, so members can work without touching each other's files.

1. **The text** is one entry in `content/anti-patterns.ts`. The guide is built from it.
2. **The rule** is `lib/rules/<member>/<anti-pattern>.ts`:

   ```ts
   export const asyncFunctionAwaitedReturn: Rule<AwaitedReturn> = {
     id: "async-function-awaited-return",
     detect({ ast }) {
       // Walk the tree and return hits: { message, from, to, target }
     },
   };
   ```

3. **Register** it in `lib/rules/index.ts`.
4. **Test** it: add cases to `tests/cases/`.

## Testing

`pnpm test` checks that:

- every rule finds its own anti-pattern in the example on its page, and nothing else
- about 150 small pieces of code give the right findings, including code that looks like an anti-pattern but isn't
- the example files, the settings and the copied Markdown work as described

Before pushing, run the full check:

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Deployment

The site is live on Vercel at **[anti-pattern-detector.vercel.app](https://anti-pattern-detector.vercel.app/)** and updates with every push to `main`. It is fully static: no settings or environment variables are needed.

Link previews, the sitemap and `robots.txt` use Vercel's production address automatically. For a custom domain, set `NEXT_PUBLIC_SITE_URL` (see [`.env.example`](.env.example)).

## Limits

- One file at a time. A component or function imported from another file is not looked into.
- Code that has a good reason to look that way is not reported. A loop whose rounds depend on each other, or state that is shown on screen, is not a finding.
- Ciphers without an IV (such as AES in ECB mode) are not reported.

## Team

| Member | Roll no. | Focus | Anti-patterns | Code | Profiles |
| --- | --- | --- | --- | --- | --- |
| Muddasar Ali Ghafoor | SP24-BSE-062 | Async | Async Function Without Await, Awaited Return in Async Function, Loop Over Array With Await, Promise.resolve().then(), Promise Executor With One Outcome | [rules](lib/rules/muddasar) | [GitHub](https://github.com/MuddasarGhafoor) · [LinkedIn](https://www.linkedin.com/in/muddasar-ali-ghafoor/) |
| Nafeesa Mushtaq | SP24-BSE-096 | React | Controlled Component, State That Does Not Affect the UI, Propless Child Component, Child With Object or Array Prop, Child With Function Prop | [rules](lib/rules/nafeesa) | [GitHub](https://github.com/Nafeesa-Mushtaq) · [LinkedIn](https://www.linkedin.com/in/nafeesa-mushtaq-182abb350/) |
| Abeera | SP24-BSE-004 | Security | Hard-coded Sensitive Information, Insecure DOM Manipulation, Unverified Cross-Origin Communication, Unprotected Cookies, Logging Sensitive Information | [rules](lib/rules/abeera) | [GitHub](https://github.com/abeera-devhub) · [LinkedIn](https://www.linkedin.com/in/abeera-mustafa-87b50b41a/) |
| Muhammad Daniyal Aslam | SP24-BSE-143 | Async and Security | Reaction Returns a Promise, Custom Promisification, Explicit Promise Constructor, JSON Injection, Use of Weak Cryptography | [rules](lib/rules/daniyal) | [GitHub](https://github.com/danyalaslam43) · [LinkedIn](https://www.linkedin.com/in/danyalaslam43/) |

## License

Released under the [MIT License](LICENSE). © 2026 Muddasar Ali Ghafoor, Nafeesa Mushtaq, Abeera and Muhammad Daniyal Aslam.
