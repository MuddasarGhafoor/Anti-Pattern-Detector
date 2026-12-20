import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import globals from "globals";
import { isTypePosition } from "@/lib/detector/ast";
import type { Fix, Rule, RuleHit } from "@/lib/detector/types";

/** Names that exist without a declaration in browsers, Node.js and common test runners. */
const knownGlobals = new Set([
  ...Object.keys(globals.builtin),
  ...Object.keys(globals.browser),
  ...Object.keys(globals.node),
  ...Object.keys(globals.commonjs),
  ...Object.keys(globals.worker),
  ...Object.keys(globals.jest),
  ...Object.keys(globals.mocha),
  ...Object.keys(globals.vitest),
]);

type Occurrence = { path: NodePath; name: string; assigned: boolean };

/** Edit distance between two names (for "did you mean" suggestions). */
function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

/** A declared name (or a common global) that the misspelled one most likely meant. */
function suggestion(path: NodePath, name: string): string | null {
  const candidates = new Set<string>();
  for (let scope: typeof path.scope | undefined = path.scope; scope; scope = scope.parent) {
    for (const candidate of Object.keys(scope.bindings)) candidates.add(candidate);
  }
  for (const common of ["console", "document", "window", "Math", "JSON", "Object", "Array", "String", "Number", "Promise", "localStorage", "setTimeout", "fetch"]) {
    candidates.add(common);
  }
  // Very short names (i, x, s) match too much to guess from.
  if (name.length < 3) return null;
  const limit = name.length <= 5 ? 1 : 2;
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    if (candidate === name || candidate.length < 3) continue;
    const d = candidate.toLowerCase() === name.toLowerCase() ? 0.5 : distance(name, candidate);
    if (d <= limit && d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best;
}

/** Where a new top-level declaration can go: after imports and "use strict". */
function topInsertOffset(ast: t.File) {
  const program = ast.program;
  let offset = program.directives.at(-1)?.end ?? 0;
  for (const statement of program.body) {
    if (t.isImportDeclaration(statement)) offset = statement.end!;
    else break;
  }
  return offset;
}

/** `count++`, `count += 1` or `count = count + 1`: the old value is read before the first write. */
function readsBeforeWriting(first: Occurrence, occurrences: Occurrence[]) {
  const parent = first.path.parentPath;
  if (!parent) return false;
  if (parent.isUpdateExpression()) return true;
  if (!parent.isAssignmentExpression()) return false;
  if (parent.node.operator !== "=") return true;
  const right = parent.get("right");
  return occurrences.some((occurrence) => occurrence !== first && occurrence.path.isDescendant(right));
}

/** One fix per undeclared name, shared by all its occurrences (so "Fix all" applies it once). */
function declareFix(code: string, ast: t.File, name: string, occurrences: Occurrence[]): Fix | undefined {
  const sorted = [...occurrences].sort((a, b) => a.path.node.start! - b.path.node.start!);
  const first = sorted[0];
  if (!first.assigned) return undefined;

  // `let count = count + 1` would crash, and only the author knows the starting value.
  if (readsBeforeWriting(first, sorted)) {
    const at = topInsertOffset(ast);
    return {
      label: `Declare \`${name}\` at the top`,
      edits: [{ from: at, to: at, insert: at === 0 ? `let ${name};\n` : `\nlet ${name};` }],
      caution: "It's read before it's first set, so give it a starting value there.",
      guess: true,
    };
  }

  // `count = 0;` as a statement, with every later use in the same function: declare it right there.
  const assignment = first.path.parentPath;
  if (
    assignment?.isAssignmentExpression({ operator: "=" }) &&
    first.path.key === "left" &&
    assignment.parentPath?.isExpressionStatement() &&
    assignment.parentPath.inList
  ) {
    const owner = first.path.getFunctionParent();
    const block = assignment.parentPath.parentPath;
    const local = sorted.every((occurrence) => {
      if (occurrence.path.getFunctionParent() !== owner) return false;
      return occurrence === first || occurrence.path.isDescendant(block!);
    });
    if (local) {
      return {
        label: `Declare \`${name}\` with let`,
        edits: [{ from: assignment.node.start!, to: assignment.node.start!, insert: "let " }],
      };
    }
  }

  const at = topInsertOffset(ast);
  return {
    label: `Declare \`${name}\` with let`,
    edits: [{ from: at, to: at, insert: at === 0 ? `let ${name};\n` : `\nlet ${name};` }],
    caution: "Declares it once at the top of the file, keeping it shared between functions.",
  };
}

/**
 * Undeclared Variable: using or assigning a name that was never declared. Assigning one
 * silently creates a global variable (in sloppy mode); reading one throws a ReferenceError
 * (ESLint: no-undef).
 */
export const undeclaredVariable: Rule = {
  id: "undeclared-variable",
  detect({ ast, code }) {
    const occurrences: Occurrence[] = [];

    const isUndeclared = (path: NodePath, name: string) => {
      if (path.scope.hasBinding(name, { noGlobals: true }) || knownGlobals.has(name)) return false;
      if (name === "arguments" && path.getFunctionParent() && !path.getFunctionParent()!.isArrowFunctionExpression()) return false;
      return !isTypePosition(path);
    };

    traverse(ast, {
      ReferencedIdentifier(path) {
        const name = (path.node as t.Identifier | t.JSXIdentifier).name;
        // `typeof maybeMissing` is the safe way to check for a global.
        if (path.parentPath.isUnaryExpression({ operator: "typeof" })) return;
        if (!isUndeclared(path, name)) return;
        const parent = path.parentPath;
        const assigned = parent.isUpdateExpression() || ((parent.isForInStatement() || parent.isForOfStatement()) && path.key === "left");
        occurrences.push({ path, name, assigned });
      },
      AssignmentExpression(path) {
        const left = path.get("left");
        if (!left.isIdentifier() || !isUndeclared(left, left.node.name)) return;
        occurrences.push({ path: left, name: left.node.name, assigned: true });
      },
    });

    const byName = new Map<string, Occurrence[]>();
    for (const occurrence of occurrences) {
      byName.set(occurrence.name, [...(byName.get(occurrence.name) ?? []), occurrence]);
    }

    const hits: RuleHit[] = [];
    for (const [name, list] of byName) {
      const declared = declareFix(code, ast, name, list);
      for (const occurrence of list) {
        const node = occurrence.path.node;
        const guess = occurrence.assigned ? null : suggestion(occurrence.path, name);
        const fix: Fix | undefined =
          declared ??
          (guess
            ? { label: `Change to \`${guess}\``, edits: [{ from: node.start!, to: node.end!, insert: guess }], guess: true }
            : undefined);
        hits.push({
          message: occurrence.assigned
            ? `\`${name}\` is assigned without being declared, so it becomes an accidental global variable.`
            : `\`${name}\` is used but never declared.${guess ? ` Did you mean \`${guess}\`?` : ""}`,
          from: node.start!,
          to: node.end!,
          fix,
        });
      }
    }
    return hits;
  },
};
