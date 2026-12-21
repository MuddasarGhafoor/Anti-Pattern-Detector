<div align="center">

<img src="app/icon.svg" alt="Anti-Pattern Detector logo" width="96" />

# Anti-Pattern Detector

**Find the anti-patterns in your JavaScript and React code. Then fix them.**

Paste code or upload a file to see every place it uses one of 20 known anti-patterns, why each one hurts, and a one-click refactoring for the 14 that can be fixed safely. A Software Re-engineering group project at COMSATS University Islamabad, Lahore Campus.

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
  <img src="docs/screenshots/detector.png" alt="The detector: code with underlined findings on the left, and the findings grouped by member on the right, with Fix all" width="100%" />
</p>

| Home | Compare after Fix all |
| :---: | :---: |
| ![The home page with a live analysis of an example file](docs/screenshots/home.png) | ![The original and the refactored code side by side](docs/screenshots/compare.png) |
| **Catalog** | **An anti-pattern page (dark mode)** |
| ![The 20 anti-patterns grouped by member](docs/screenshots/catalog.png) | ![The Props in Initial State page with the finding marked in the example](docs/screenshots/pattern-dark.png) |

## Table of contents

- [About](#about)
- [What's inside](#whats-inside)
- [The 20 anti-patterns](#the-20-anti-patterns)
- [Getting started](#getting-started)
- [How it's built](#how-its-built)
- [Adding or changing a rule](#adding-or-changing-a-rule)
- [Testing](#testing)
- [Deployment](#deployment)
- [Team](#team)
- [Roadmap](#roadmap)
- [Sources](#sources)
- [License](#license)

## About

The course project has two parts:

1. **Assignment 1, detection.** Give the tool some code (paste it or upload a file) and it shows every anti-pattern in it.
2. **Assignment 2, refactoring.** Change the code so the anti-patterns are gone.

Our group covers 20 anti-patterns from the research on JavaScript and React code smells, five per member. This site does both parts in one place. It parses the code into a syntax tree with Babel, runs one rule per anti-pattern, marks every finding in the editor and explains it, and offers a safe automatic fix for 14 of the 20, with a before and after comparison.

Everything runs in the browser. The code never leaves the page: there is no server, no database and no sign-in.

## What's inside

### The detector

- Paste code, upload a file or drop one on the editor (`.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, up to 512 KB).
- A real parser, not regular expressions: Babel 8 with JSX and TypeScript support, plus scope analysis, so findings point at exact ranges and know which variable is which.
- Findings are underlined in the editor (CodeMirror 6) with a message on hover, and listed in a panel grouped by member and anti-pattern, with their severity and a link to the anti-pattern's page.
- Filter the list by member, see the count for each severity, and copy a Markdown report of all findings.
- Adjustable thresholds (line length, component size, props, file size, boolean states) and a switch for every rule, saved in the browser.
- Ready-made examples: a tour file with findings from all four members, one file per member with all five of their anti-patterns, a clean file, and the 20 catalog examples.

### Refactoring

| Feature | Details |
| --- | --- |
| **Fix one** | A Fix button on each fixable finding, in the list and in the editor's hover message. |
| **Fix all** | Applies the fixes that don't overlap, checks the code again, and repeats. A round that would break the code is never kept. |
| **Your formatting stays** | Fixes are small text edits on your code, not a reprint of the whole file. Imports a fix leaves unused are removed. |
| **Compare** | The original and the refactored code side by side or in one column, with Restore original. Every fix can be undone. |
| **Honest fixes** | A fix that could change behaviour in rare cases says so, and guesses (like a likely typo) are offered one at a time but never applied by Fix all. |

### The site

- A home page with a live analysis of an example.
- A catalog of all 20 anti-patterns. Each has its own page with the anti-pattern in code, a refactored version, why it is a problem, how the detector finds it (with a link to the rule's source), how to fix it, and what the automatic fix produces. The marks and the fixed code on these pages come from running the real detector at build time.
- A team page with each member's roll number, GitHub and LinkedIn, anti-patterns and rule folder.
- Light and dark mode, works on phones, keyboard friendly, and respects reduced motion.

## The 20 anti-patterns

| # | Anti-pattern | Member | Type | Severity | Auto-fix |
| ---: | --- | --- | --- | --- | :---: |
| 1 | [Variable Re-assign](lib/rules/muddasar/variable-reassign.ts) | Muddasar Ali Ghafoor | JavaScript | Medium | Yes |
| 2 | [Assignment in Conditional Statement](lib/rules/muddasar/assignment-in-condition.ts) | Muddasar Ali Ghafoor | JavaScript | High | Yes |
| 3 | [This-Assign](lib/rules/muddasar/this-assign.ts) | Muddasar Ali Ghafoor | JavaScript | Low | Yes |
| 4 | [Extra Bind](lib/rules/muddasar/extra-bind.ts) | Muddasar Ali Ghafoor | JavaScript | Low | Yes |
| 5 | [Lengthy Lines](lib/rules/muddasar/lengthy-lines.ts) | Muddasar Ali Ghafoor | JavaScript | Low | Yes |
| 6 | [Force Update](lib/rules/nafeesa/force-update.ts) | Nafeesa Mushtaq | React | High | No |
| 7 | [Props in Initial State](lib/rules/nafeesa/props-in-initial-state.ts) | Nafeesa Mushtaq | React | Medium | Yes |
| 8 | [Uncontrolled Components](lib/rules/nafeesa/uncontrolled-components.ts) | Nafeesa Mushtaq | React | Medium | Yes |
| 9 | [JSX Outside the Render Method](lib/rules/nafeesa/jsx-outside-render.ts) | Nafeesa Mushtaq | React | Low | Yes |
| 10 | [Inheritance Instead of Composition](lib/rules/nafeesa/inheritance-instead-of-composition.ts) | Nafeesa Mushtaq | React | Medium | No |
| 11 | [Direct DOM Manipulation](lib/rules/abeera/direct-dom-manipulation.ts) | Abeera | React | High | No |
| 12 | [Too Many Props](lib/rules/abeera/too-many-props.ts) | Abeera | React | Medium | No |
| 13 | [Large Component](lib/rules/abeera/large-component.ts) | Abeera | React | Medium | No |
| 14 | [Large File](lib/rules/abeera/large-file.ts) | Abeera | React | Low | No |
| 15 | [Multiple Booleans for State](lib/rules/abeera/multiple-booleans-for-state.ts) | Abeera | React | Medium | Yes |
| 16 | [Use of eval()](lib/rules/daniyal/use-of-eval.ts) | Muhammad Daniyal Aslam | JavaScript | High | Yes |
| 17 | [Loose Equality](lib/rules/daniyal/loose-equality.ts) | Muhammad Daniyal Aslam | JavaScript | Medium | Yes |
| 18 | [Undeclared Variable](lib/rules/daniyal/undeclared-variable.ts) | Muhammad Daniyal Aslam | JavaScript | High | Yes |
| 19 | [Use Before Define](lib/rules/daniyal/use-before-define.ts) | Muhammad Daniyal Aslam | JavaScript | Medium | Yes |
| 20 | [Missing Curly Braces](lib/rules/daniyal/missing-curly-braces.ts) | Muhammad Daniyal Aslam | JavaScript | Low | Yes |

The six without an automatic fix need a design decision (how to split a component, what to compose instead of inheriting), so their pages explain how to refactor them by hand.

### Default thresholds

The size-based rules flag code **above** these limits. They can be changed in the detector's settings.

| Setting | Default | Source |
| --- | ---: | --- |
| Longest line | 100 characters | Airbnb JavaScript Style Guide |
| Lines in one component | 128 | ReactSniffer |
| Methods in one component | 4 | ReactSniffer |
| Props per component | 13 | ReactSniffer |
| Lines in one file | 218 | ReactSniffer |
| Components in one file | 2 | ReactSniffer |
| Imported names in one file | 20 | ReactSniffer |
| Boolean states in one component | 2 | Our choice (the source names the smell but gives no number) |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) 22 or later
- [pnpm](https://pnpm.io/) (`corepack enable` sets it up)

### 1. Clone and install

```bash
git clone https://github.com/MuddasarGhafoor/Anti-Pattern-Detector.git
cd Anti-Pattern-Detector
pnpm install
```

### 2. Run the app

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). No environment variables or database are needed.

### Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the development server |
| `pnpm build` | Create a production build (every page is static) |
| `pnpm start` | Serve the production build |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Generate the route types and check types without building |
| `pnpm test` | Run the rule tests |
| `pnpm clean` | Delete `.next` (fixes a stale Turbopack cache) |

### Try these

Open `/detector?example=<id>` to load an example straight into the detector. The links open the live demo; locally, use the same paths on `localhost:3000`.

| Example | Link | What to look for |
| --- | --- | --- |
| Tour | [`/detector?example=tour`](https://anti-pattern-detector.vercel.app/detector?example=tour) | Findings from all four members in one form, then Fix all and Compare |
| One member's five | [`/detector?example=muddasar`](https://anti-pattern-detector.vercel.app/detector?example=muddasar) (or [`nafeesa`](https://anti-pattern-detector.vercel.app/detector?example=nafeesa), [`abeera`](https://anti-pattern-detector.vercel.app/detector?example=abeera), [`daniyal`](https://anti-pattern-detector.vercel.app/detector?example=daniyal)) | Every anti-pattern of one member in a single file |
| Clean code | [`/detector?example=clean`](https://anti-pattern-detector.vercel.app/detector?example=clean) | A component with no findings |
| One anti-pattern | [`/detector?example=loose-equality`](https://anti-pattern-detector.vercel.app/detector?example=loose-equality) | Any anti-pattern's catalog example, by its id |

## How it's built

```mermaid
flowchart LR
    code[Your code] --> parse[Babel parser<br/>syntax tree + scopes]
    parse --> react[React helpers<br/>components, props, state]
    react --> rules[20 rules<br/>lib/rules]
    rules --> findings[Findings]
    findings --> ui[Editor marks<br/>and results panel]
    findings --> fixes[Fixes<br/>text edits]
    fixes --> check[Check again<br/>and compare]
```

1. **Parse** (`lib/detector/parse.ts`): Babel reads JavaScript or TypeScript with JSX. Small syntax problems are recovered from and shown as warnings; a real syntax error is shown at its line.
2. **Understand React** (`lib/detector/react.ts`): finds function and class components, their props, state and methods, so the React rules share one view of the code.
3. **Run the rules** (`lib/rules/`): each rule gets the syntax tree, the source and the settings, and returns findings with a message, a range and, where it's safe, a fix.
4. **Fix** (`lib/detector/analyze.ts`): a fix is a list of text edits (or, for long lines, a Prettier run on that one statement). After a fix, imports that became unused are removed and the code is checked again.

### Tech stack

| Layer | Technology |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router, static pages, Turbopack), React 19 |
| Language | TypeScript (strict) |
| Analysis | [Babel 8](https://babeljs.io) (`@babel/parser`, `@babel/traverse`, `@babel/types`) and [globals](https://github.com/sindresorhus/globals) for known browser and Node names |
| Editor | [CodeMirror 6](https://codemirror.net) with `@codemirror/merge` for the compare view |
| Formatting | [Prettier 3](https://prettier.io), loaded only when a long line is fixed |
| UI | [Tailwind CSS v4](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com) on Base UI, [lucide](https://lucide.dev) icons, [Motion](https://motion.dev) for animation, [Sonner](https://sonner.emilkowal.ski) toasts |
| Tests | Node's test runner through [tsx](https://tsx.is) |
| Package manager | pnpm |

### Project structure

```text
app/
├── page.tsx               # Home page
├── detector/              # The detector
├── anti-patterns/         # Catalog, and one page per anti-pattern ([slug])
├── team/                  # Team page
├── sitemap.ts, robots.ts  # Files for search engines
└── opengraph-image.png    # Link preview card (plus icon.svg, favicon.ico and apple-icon.png)
components/
├── detector/              # Workspace, editor, results panel, compare view, settings, examples menu
├── code/                  # Highlighted read-only code blocks with finding marks
└── ui/                    # shadcn/ui components
content/
├── anti-patterns.ts       # The 20 anti-patterns: text, examples and sources
├── samples.ts             # Example files for the detector
├── team.ts                # Members, roll numbers and profile links
├── home.ts                # Home page text and snippets
└── site.ts                # Site name, course, university, live and repo links
lib/
├── detector/              # The engine: parse, analyze, React helpers, edits, fixes, report
└── rules/                 # One file per anti-pattern, in a folder per member
    ├── muddasar/
    ├── nafeesa/
    ├── abeera/
    └── daniyal/
tests/
└── rules.test.ts          # Detection and fix tests for every rule and example
docs/screenshots/          # Images for this README
```

## Adding or changing a rule

Each member's rules live in their own folder, so members can work without touching each other's files.

1. **The text** (name, summary, why, detection, fix, examples and source) is one entry in `content/anti-patterns.ts`. The catalog page is built from it.
2. **The detection** is `lib/rules/<member>/<anti-pattern>.ts`. A rule exports an `id`, an optional `reactOnly` flag, and a `detect(context)` function that returns hits:

   ```ts
   export const looseEquality: Rule = {
     id: "loose-equality",
     detect({ ast, code }) {
       const hits: RuleHit[] = [];
       traverse(ast, {
         BinaryExpression(path) {
           if (path.node.operator !== "==" && path.node.operator !== "!=") return;
           hits.push({
             message: "`==` converts types before comparing. Use `===` instead.",
             from: path.node.start!,
             to: path.node.end!,
             fix: { label: "Use ===", edits: [/* { from, to, insert } */] },
           });
         },
       });
       return hits;
     },
   };
   ```

3. **Register** the rule in `lib/rules/index.ts`.
4. **Test** it in `tests/rules.test.ts` (detection, the fix's output, and that clean code gives no findings).

## Testing

```bash
pnpm test
```

The tests cover every rule: each anti-pattern's catalog example is found, clean code gives no false positives, each fix produces the expected code, Fix all leaves code that still parses, and every example file shows the anti-patterns it is meant to show.

Before pushing, run the full check:

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Deployment

The live site runs on Vercel: **[anti-pattern-detector.vercel.app](https://anti-pattern-detector.vercel.app/)**.

The site is fully static, so your own copy needs no setup either:

1. Import the repository into [Vercel](https://vercel.com/new).
2. Keep the detected Next.js settings. No environment variables are needed.
3. Deploy.

Link previews, the sitemap (`/sitemap.xml`) and `robots.txt` use Vercel's production address automatically. If you add a custom domain, set `NEXT_PUBLIC_SITE_URL` to it (see [`.env.example`](.env.example)).

## Team

| Member | Roll no. | Focus | Anti-patterns | Rules | Profiles |
| --- | --- | --- | --- | --- | --- |
| Muddasar Ali Ghafoor | SP24-BSE-062 | JavaScript | Variable Re-assign, Assignment in Conditional Statement, This-Assign, Extra Bind, Lengthy Lines | [`lib/rules/muddasar`](lib/rules/muddasar) | [GitHub](https://github.com/MuddasarGhafoor) · [LinkedIn](https://www.linkedin.com/in/muddasar-ali-ghafoor/) |
| Nafeesa Mushtaq | SP24-BSE-096 | React | Force Update, Props in Initial State, Uncontrolled Components, JSX Outside the Render Method, Inheritance Instead of Composition | [`lib/rules/nafeesa`](lib/rules/nafeesa) | [GitHub](https://github.com/Nafeesa-Mushtaq) · [LinkedIn](https://www.linkedin.com/in/nafeesa-mushtaq-182abb350/) |
| Abeera | SP24-BSE-004 | React | Direct DOM Manipulation, Too Many Props, Large Component, Large File, Multiple Booleans for State | [`lib/rules/abeera`](lib/rules/abeera) | [LinkedIn](https://www.linkedin.com/in/abeera-mustafa-87b50b41a/) |
| Muhammad Daniyal Aslam | SP24-BSE-143 | JavaScript | Use of eval(), Loose Equality, Undeclared Variable, Use Before Define, Missing Curly Braces | [`lib/rules/daniyal`](lib/rules/daniyal) | [GitHub](https://github.com/danyalaslam43) · [LinkedIn](https://www.linkedin.com/in/danyalaslam43/) |

## Roadmap

- [x] Assignment 1: detect all 20 anti-patterns in pasted or uploaded code
- [x] Catalog with examples, explanations and sources
- [x] Assignment 2 (started early): automatic fixes for 14 anti-patterns, with a before and after comparison
- [x] Deploy online ([live demo](https://anti-pattern-detector.vercel.app/))
- [ ] Guided refactoring steps for the other six
- [ ] Check a whole folder at once

## Sources

- Saboury, Musavi, Khomh and Antoniol, “An Empirical Study of Code Smells in JavaScript Projects” (SANER 2017)
- Ferreira and Valente, “Detecting Code Smells in React-based Web Apps” (Information and Software Technology, 2023), and the ReactSniffer tool
- Nunes, “Detection of Code Smells in React with TypeScript Applications” (Universidade Federal do Ceará, 2023), whose ReactSniffer fork adds Multiple Booleans for State
- Airbnb JavaScript Style Guide (line length)
- ESLint rules: `no-cond-assign`, `consistent-this`, `no-extra-bind`, `no-eval`, `no-implied-eval`, `no-new-func`, `eqeqeq`, `no-undef`, `no-use-before-define`, `curly`
- React documentation, “Choosing the State Structure”

## License

Released under the [MIT License](LICENSE). © 2026 Muddasar Ali Ghafoor, Nafeesa Mushtaq, Abeera and Muhammad Daniyal Aslam.

---

<div align="center">

Built by [MuddasarGhafoor](https://github.com/MuddasarGhafoor) with [Nafeesa Mushtaq](https://github.com/Nafeesa-Mushtaq), Abeera and [Muhammad Daniyal Aslam](https://github.com/danyalaslam43) · [Live demo](https://anti-pattern-detector.vercel.app/)

</div>
