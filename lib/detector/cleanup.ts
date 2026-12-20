import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { removeNode } from "@/lib/detector/edits";
import { parseCode } from "@/lib/detector/parse";
import type { TextEdit } from "@/lib/detector/types";

/** Named imports from "react" that the code actually uses. */
function usedReactImports(ast: t.File): Set<string> {
  const used = new Set<string>();
  traverse(ast, {
    ImportDeclaration(path) {
      if (path.node.source.value !== "react") return;
      for (const specifier of path.get("specifiers")) {
        if (!specifier.isImportSpecifier()) continue;
        const binding = path.scope.getBinding(specifier.node.local.name);
        if (binding?.referenced) used.add(specifier.node.local.name);
      }
    },
  });
  return used;
}

/**
 * After a fix, removes React imports (like useRef) that were used before it and aren't any more,
 * so the refactored code doesn't end with leftovers. Imports that were already unused are kept.
 */
export function removeLeftoverImports(before: string, after: string, fileName?: string): string {
  const old = parseCode(before, fileName);
  const next = parseCode(after, fileName);
  if (!old.ok || !next.ok) return after;
  const usedBefore = usedReactImports(old.ast);
  const usedAfter = usedReactImports(next.ast);

  const edits: TextEdit[] = [];
  for (const statement of next.ast.program.body) {
    if (!t.isImportDeclaration(statement) || statement.source.value !== "react") continue;
    const named = statement.specifiers.filter((specifier): specifier is t.ImportSpecifier => t.isImportSpecifier(specifier));
    const leftovers = named.filter((specifier) => usedBefore.has(specifier.local.name) && !usedAfter.has(specifier.local.name));
    if (leftovers.length === 0) continue;

    if (leftovers.length === statement.specifiers.length) {
      // Nothing left to import: drop the whole line.
      edits.push(removeNode(after, statement));
    } else if (leftovers.length === named.length) {
      // `import React, { useRef } from "react"` → `import React from "react"`
      const open = after.lastIndexOf("{", named[0].start!);
      const close = after.indexOf("}", named.at(-1)!.end!);
      const comma = after.lastIndexOf(",", open);
      edits.push({ from: comma, to: close + 1, insert: "" });
    } else {
      const kept = named.filter((specifier) => !leftovers.includes(specifier)).map((specifier) => after.slice(specifier.start!, specifier.end!));
      edits.push({ from: named[0].start!, to: named.at(-1)!.end!, insert: kept.join(", ") });
    }
  }
  if (edits.length === 0) return after;
  const sorted = edits.sort((a, b) => b.from - a.from);
  let result = after;
  for (const edit of sorted) result = result.slice(0, edit.from) + edit.insert + result.slice(edit.to);
  return result;
}
