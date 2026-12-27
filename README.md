<div align="center">

<img src="app/icon.svg" alt="Anti-Pattern Detector logo" width="96" />

# Anti-Pattern Detector

**Find the anti-patterns in your JavaScript and React code. Then fix them all.**

Paste code or upload a file to see every place it uses one of 20 anti-patterns from research papers, why each one hurts, and a one-click refactoring for all of them. A Software Re-engineering group project at COMSATS University Islamabad, Lahore Campus.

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

| Compare after Fix all | Quality report |
| :---: | :---: |
| ![The original and the refactored code side by side](docs/screenshots/compare.png) | ![The quality report with score, findings by severity and findings over time](docs/screenshots/report.png) |
| **Catalog** | **An anti-pattern page (dark mode)** |
| ![The 20 anti-patterns grouped by member](docs/screenshots/catalog.png) | ![The Loop Over Array With Await page with the finding marked in the example](docs/screenshots/pattern-dark.png) |
| **Home** | **The detection version** |
| ![The home page with a live analysis of an example](docs/screenshots/home.png) | ![The detector without Fix, Fix all and Compare](docs/screenshots/detection-version.png) |

## Table of contents

- [About](#about)
- [Two versions](#two-versions)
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

The tool parses JavaScript, JSX, TypeScript or TSX into a syntax tree with Babel, runs one rule per anti-pattern, marks every finding in the editor and explains it. In the refactoring version, every finding also has an automatic fix, based on the solution in the paper the anti-pattern comes from.

Everything runs in the browser. The code never leaves the page: there is no server, no database and no sign-in.

## Two versions

The course asks for two submissions. Both are built from this repository, with one setting:

| | Assignment 3: detection | Assignment 4: refactoring |
| --- | --- | --- |
| `NEXT_PUBLIC_EDITION` | `detect` | `refactor` (or not set) |
| Finds the 20 anti-patterns | Yes | Yes |
| Fix, Fix all and Compare | No | Yes |
| Report | Score, findings and history | Also what was fixed automatically |
| Start it locally | `pnpm dev:detect` | `pnpm dev` |

Both versions run the same rules in `lib/rules` and show the same findings. The refactorings are separate, in `lib/fixes`. The setting is read in [`lib/edition.ts`](lib/edition.ts).

## The papers

Each paper describes the anti-patterns and how to solve them.

1. Alexi Turcotte, Michael D. Shah, Mark W. Aldrich and Frank Tip, [“DrAsync: Identifying and Visualizing Anti-Patterns in Asynchronous JavaScript”](https://doi.org/10.1145/3510003.3510097), ICSE 2022. We cover all eight of its anti-patterns.
2. Khalili, Gokhale, Turcotte, Xu and Tip, [“Remediating Superfluous Re-Rendering in React Applications”](https://doi.org/10.1145/3744916.3773235), ICSE 2026. We cover all five of its anti-patterns.
3. Kambhampati, Mohammed and Milani Fard, [“Characterizing JavaScript Security Code Smells”](https://arxiv.org/abs/2411.19358), arXiv:2411.19358, 2024 (a preprint). We cover seven of its 24 smells.

## The 20 anti-patterns

The names link to the detection rules. Every anti-pattern also has its own page on the site, with an example, why it's a problem, how it's found and how it's solved.

| # | Anti-pattern | Member | Severity | Paper | Automatic fix |
| ---: | --- | --- | --- | :---: | --- |
| 1 | [Async Function Without Await](lib/rules/muddasar/async-function-no-await.ts) | Muddasar Ali Ghafoor | Low | [1] | [Code](lib/fixes/muddasar/async-function-no-await.ts): Removes `async`. When the file chains `.then()`, `.catch()` or `.finally()` on the result, the function keeps returning a promise with `Promise.resolve()` and `Promise.reject()`. |
| 2 | [Awaited Return in Async Function](lib/rules/muddasar/async-function-awaited-return.ts) | Muddasar Ali Ghafoor | Low | [1] | [Code](lib/fixes/muddasar/async-function-awaited-return.ts): Removes the `await`. |
| 3 | [Loop Over Array With Await](lib/rules/muddasar/loop-over-array-with-await.ts) | Muddasar Ali Ghafoor | High | [1] | [Code](lib/fixes/muddasar/loop-over-array-with-await.ts): Rewrites the loop as `await Promise.all(items.map(...))`. An array filled with `push()` becomes the result of `Promise.all()`. |
| 4 | [Promise.resolve().then()](lib/rules/muddasar/promise-resolve-then.ts) | Muddasar Ali Ghafoor | Low | [1] | [Code](lib/fixes/muddasar/promise-resolve-then.ts): Moves the function call inside `Promise.resolve()`, or uses the promise itself. When a `.catch()` follows, it uses `Promise.try()` so that errors still get there. |
| 5 | [Promise Executor With One Outcome](lib/rules/muddasar/executor-one-arg-used.ts) | Muddasar Ali Ghafoor | Medium | [1] | [Code](lib/fixes/muddasar/executor-one-arg-used.ts): Replaces the constructor with `Promise.resolve()`, `Promise.reject()`, the existing promise or an async function. |
| 6 | [Controlled Component](lib/rules/nafeesa/controlled-component.ts) | Nafeesa Mushtaq | Medium | [2] | [Code](lib/fixes/nafeesa/controlled-component.ts): Replaces the state with `useRef`, `value` with `ref` (and `defaultValue` when there is a starting text), removes the `onChange` and updates the event handlers. |
| 7 | [State That Does Not Affect the UI](lib/rules/nafeesa/state-not-affecting-ui.ts) | Nafeesa Mushtaq | Medium | [2] | [Code](lib/fixes/nafeesa/state-not-affecting-ui.ts): Replaces `useState` with `useRef`, reads with `ref.current` and setter calls with assignments. |
| 8 | [Propless Child Component](lib/rules/nafeesa/propless-child-component.ts) | Nafeesa Mushtaq | Medium | [2] | [Code](lib/fixes/nafeesa/propless-child-component.ts): Wraps the component in `memo()` and adds the import. |
| 9 | [Child With Object or Array Prop](lib/rules/nafeesa/child-with-object-or-array-prop.ts) | Nafeesa Mushtaq | Medium | [2] | [Code](lib/fixes/nafeesa/child-with-object-or-array-prop.ts): Wraps the component in `memo()` and adds the import. |
| 10 | [Child With Function Prop](lib/rules/nafeesa/child-with-function-prop.ts) | Nafeesa Mushtaq | Medium | [2] | [Code](lib/fixes/nafeesa/child-with-function-prop.ts): Adds `useCallback` with its dependency list, and `memo` around the child. Functions written in the JSX get a name first. |
| 11 | [Hard-coded Sensitive Information](lib/rules/abeera/hard-coded-sensitive-information.ts) | Abeera | High | [3] | [Code](lib/fixes/abeera/hard-coded-sensitive-information.ts): Replaces the text with `process.env.NAME`, named after what it's for (or `import.meta.env` in Vite projects). |
| 12 | [Insecure DOM Manipulation](lib/rules/abeera/insecure-dom-manipulation.ts) | Abeera | High | [3] | [Code](lib/fixes/abeera/insecure-dom-manipulation.ts): Uses `textContent`, `append()`, `replaceWith()` or `insertAdjacentText()` for plain values. In HTML with tags of its own, it wraps each value in an `escapeHtml()` function and adds that function. A value that is HTML itself is cleaned with DOMPurify. |
| 13 | [Unverified Cross-Origin Communication](lib/rules/abeera/unverified-cross-origin-communication.ts) | Abeera | High | [3] | [Code](lib/fixes/abeera/unverified-cross-origin-communication.ts): Replaces `"*"` with the site that was opened, the sender's origin or your own origin, and adds an origin check at the top of the listener. |
| 14 | [Unprotected Cookies](lib/rules/abeera/unprotected-cookies.ts) | Abeera | Medium | [3] | [Code](lib/fixes/abeera/unprotected-cookies.ts): Adds `Secure` to the cookie text, or `secure: true` to the options. |
| 15 | [Logging Sensitive Information](lib/rules/abeera/logging-sensitive-information.ts) | Abeera | High | [3] | [Code](lib/fixes/abeera/logging-sensitive-information.ts): Replaces the value with `****`, and keeps the rest of the message. |
| 16 | [Reaction Returns a Promise](lib/rules/daniyal/reaction-returns-promise.ts) | Muhammad Daniyal Aslam | Low | [1] | [Code](lib/fixes/daniyal/reaction-returns-promise.ts): Replaces `Promise.resolve(value)` with `value`, and `Promise.reject(error)` with `throw error`. |
| 17 | [Custom Promisification](lib/rules/daniyal/custom-promisification.ts) | Muhammad Daniyal Aslam | Medium | [1] | [Code](lib/fixes/daniyal/custom-promisification.ts): Replaces the constructor with `promisify(fn)(...)`, and adds the import. Extra steps in the callback move to a `.then()`. |
| 18 | [Explicit Promise Constructor](lib/rules/daniyal/explicit-promise-constructor.ts) | Muhammad Daniyal Aslam | Medium | [1] | [Code](lib/fixes/daniyal/explicit-promise-constructor.ts): Removes the constructor and returns the promise chain. Callbacks that change the value stay, with `return` and `throw`. |
| 19 | [JSON Injection](lib/rules/daniyal/json-injection.ts) | Muhammad Daniyal Aslam | High | [3] | [Code](lib/fixes/daniyal/json-injection.ts): Rebuilds the text as an object inside `JSON.stringify()`, and replaces `eval()` with `JSON.parse()`. |
| 20 | [Use of Weak Cryptography](lib/rules/daniyal/weak-cryptography.ts) | Muhammad Daniyal Aslam | High | [3] | [Code](lib/fixes/daniyal/weak-cryptography.ts): Changes the algorithm to SHA-256 or AES-128, the RSA key to 2048 bits, and replaces the md5 and sha1 packages with Node's `createHash()`. |

Severity: high is for security holes and slow loops, medium for wasted work and smaller risks, low for a small extra step.

## What's inside

### The detector

- Paste code, upload a file or drop one on the editor (`.js`, `.jsx`, `.ts`, `.tsx`, `.mjs`, `.cjs`, up to 512 KB).
- Findings are underlined in the editor with a message on hover, and listed in a panel grouped by member and anti-pattern, with their severity and a link to the anti-pattern's page.
- Filter the list by member, turn single anti-patterns off, and copy a Markdown report of all findings.
- Ready-made examples: a file with something from every member, one file per member with all five of their anti-patterns, a clean file, and the 20 catalog examples.

### Refactoring (Assignment 4)

- **Fix** changes one finding, from the list or from the message in the editor. **Fix all** fixes everything, checks the code again and repeats until nothing is left. A round that would break the code is never kept.
- Fixes are small text edits, so the rest of the file keeps its formatting. Imports are added and removed as needed.
- **Compare** shows the original and the refactored code side by side or in one column. Every fix can be undone.
- When a fix has a consequence (a new environment variable, a package to install, old hashes that no longer match), the finding says so.

### Quality report

The Report page shows a score out of 100 with a grade, the findings by severity, member and anti-pattern, a chart over time and the history of changes. Every chart has a table view. The report can be downloaded as Markdown or printed.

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
| `pnpm dev` | Start the refactoring version |
| `pnpm dev:detect` | Start the detection version |
| `pnpm build`, `pnpm build:detect` | Create a production build of either version (every page is static) |
| `pnpm start` | Serve the last build |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Generate the route types and check types without building |
| `pnpm test` | Run the tests |
| `pnpm clean` | Delete `.next` |

[`/detector?example=tour`](https://anti-pattern-detector.vercel.app/detector?example=tour) opens an example straight away. Instead of `tour`, use `clean`, a member (`muddasar`, `nafeesa`, `abeera`, `daniyal`) or any anti-pattern's id, like `loop-over-array-with-await`.

## How it's built

```mermaid
flowchart LR
    code[Your code] --> parse[Babel parser<br/>syntax tree and scopes]
    parse --> rules[20 rules<br/>lib/rules]
    rules --> findings[Findings]
    findings --> ui[Editor marks,<br/>results and report]
    findings --> fixes[20 fixes<br/>lib/fixes<br/>refactoring version only]
    fixes --> check[Parse and check again]
    check --> rules
```

1. **Parse** (`lib/detector/parse.ts`): Babel reads the code. Small syntax problems are shown as warnings; a real syntax error is shown at its line.
2. **Detect** (`lib/rules/`): each rule walks the syntax tree and returns hits: a message, a range and a `target`, the parts of the code its fix needs.
3. **Fix** (`lib/fixes/`): each fix gets the `target` of its own rule and returns a list of text edits.
4. **Repeat** (`lib/detector/analyze.ts`): Fix all applies the edits that don't overlap, checks that the code still parses, and runs the rules again.
5. **Report** (`lib/activity.ts`, `lib/detector/quality.ts`): the history is kept in the browser, and combined with a fresh analysis on the report page.

| Layer | Technology |
| --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router, static pages), React 19, TypeScript (strict) |
| Analysis | [Babel 8](https://babeljs.io) (`@babel/parser`, `@babel/traverse`, `@babel/types`) |
| Editor | [CodeMirror 6](https://codemirror.net) with `@codemirror/merge` for the compare view |
| UI | [Tailwind CSS v4](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com) on Base UI, [lucide](https://lucide.dev) icons, [Motion](https://motion.dev), [Sonner](https://sonner.emilkowal.ski) |
| Tests | Node's test runner through [tsx](https://tsx.is) |

```text
app/                       # Pages: home, detector, anti-patterns (and one page each), report, team
components/                # The detector, the report with its charts, code blocks, shared UI
content/
├── anti-patterns.ts       # The 20 anti-patterns: text, examples and their paper
├── papers.ts              # The three papers
├── samples.ts             # Example files for the detector
└── team.ts, home.ts, site.ts
lib/
├── edition.ts             # Detection or refactoring version
├── detector/              # The engine: parse, analyze, helpers for promises, React and edits, score, report
├── rules/<member>/        # One detection rule per anti-pattern
└── fixes/<member>/        # One fix per anti-pattern
tests/
├── cases/*.txt            # About 150 small pieces of code with the exact result after Fix all
└── *.test.ts
```

## Adding or changing a rule

Each member's rules and fixes live in their own folders, so members can work without touching each other's files.

1. **The text** is one entry in `content/anti-patterns.ts`. The catalog page is built from it.
2. **The rule** is `lib/rules/<member>/<anti-pattern>.ts`:

   ```ts
   export const asyncFunctionAwaitedReturn: Rule<AwaitedReturn> = {
     id: "async-function-awaited-return",
     detect({ ast }) {
       // Walk the tree and return hits: { message, from, to, target }
     },
   };
   ```

3. **The fix** is `lib/fixes/<member>/<anti-pattern>.ts`. It gets the rule's `target` and returns a label and edits:

   ```ts
   export const fixAsyncFunctionAwaitedReturn: Fixer<AwaitedReturn> = (target, { code }) => ({
     label: "Remove await",
     edits: [{ from, to, insert: "" }],
   });
   ```

4. **Register** both in `lib/rules/index.ts` and `lib/fixes/index.ts`.
5. **Test** it: add cases to `tests/cases/`.

## Testing

`pnpm test` checks that:

- every catalog example is found, and Fix all turns it into exactly the solution shown on its page
- about 150 small pieces of code give the right findings and the exact expected code after Fix all, including code that looks like an anti-pattern but isn't
- code gives the same results before and after a fix, by running both
- nothing is left in any example file after Fix all, and the code still parses
- both versions show the same findings, and the detection version's reports never mention fixes

Before pushing, run the full check:

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Deployment

The refactoring version is live at **[anti-pattern-detector.vercel.app](https://anti-pattern-detector.vercel.app/)** and updates with every push to `main`.

The site is fully static. Each version is its own [Vercel](https://vercel.com/new) project, made from this same repository:

1. **Refactoring:** no settings needed.
2. **Detection:** add the environment variable `NEXT_PUBLIC_EDITION` with the value `detect` before the first deploy.

Link previews, the sitemap and `robots.txt` use Vercel's production address automatically. For a custom domain, set `NEXT_PUBLIC_SITE_URL` (see [`.env.example`](.env.example)).

## Limits

- One file at a time. A component or function imported from another file is not looked into.
- A rule reports only code its solution fits. A loop whose rounds depend on each other, or state that is shown on screen, is not a finding.
- Fixes are tested, but some need a step from you: setting an environment variable, installing DOMPurify, or making new hashes for stored ones. The finding says so.
- Ciphers without an IV (such as AES in ECB mode) are not reported, because replacing them would change the format of stored data.

## Team

| Member | Roll no. | Focus | Anti-patterns | Code | Profiles |
| --- | --- | --- | --- | --- | --- |
| Muddasar Ali Ghafoor | SP24-BSE-062 | Async | Async Function Without Await, Awaited Return in Async Function, Loop Over Array With Await, Promise.resolve().then(), Promise Executor With One Outcome | [rules](lib/rules/muddasar), [fixes](lib/fixes/muddasar) | [GitHub](https://github.com/MuddasarGhafoor) · [LinkedIn](https://www.linkedin.com/in/muddasar-ali-ghafoor/) |
| Nafeesa Mushtaq | SP24-BSE-096 | React | Controlled Component, State That Does Not Affect the UI, Propless Child Component, Child With Object or Array Prop, Child With Function Prop | [rules](lib/rules/nafeesa), [fixes](lib/fixes/nafeesa) | [GitHub](https://github.com/Nafeesa-Mushtaq) · [LinkedIn](https://www.linkedin.com/in/nafeesa-mushtaq-182abb350/) |
| Abeera | SP24-BSE-004 | Security | Hard-coded Sensitive Information, Insecure DOM Manipulation, Unverified Cross-Origin Communication, Unprotected Cookies, Logging Sensitive Information | [rules](lib/rules/abeera), [fixes](lib/fixes/abeera) | [GitHub](https://github.com/abeera-devhub) · [LinkedIn](https://www.linkedin.com/in/abeera-mustafa-87b50b41a/) |
| Muhammad Daniyal Aslam | SP24-BSE-143 | Async and Security | Reaction Returns a Promise, Custom Promisification, Explicit Promise Constructor, JSON Injection, Use of Weak Cryptography | [rules](lib/rules/daniyal), [fixes](lib/fixes/daniyal) | [GitHub](https://github.com/danyalaslam43) · [LinkedIn](https://www.linkedin.com/in/danyalaslam43/) |

## License

Released under the [MIT License](LICENSE). © 2026 Muddasar Ali Ghafoor, Nafeesa Mushtaq, Abeera and Muhammad Daniyal Aslam.
