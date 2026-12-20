import * as t from "@babel/types";
import type { Rule } from "@/lib/detector/types";

/**
 * Large File: a file with too many lines, components or imports (ReactSniffer thresholds:
 * 218 lines, 2 components, 20 imports). Each component should live in its own file.
 */
export const largeFile: Rule = {
  id: "large-file",
  detect({ ast, lines, components, settings }) {
    // Don't count trailing blank lines.
    let total = lines.count;
    while (total > 1 && lines.get(total).trim() === "") total--;

    const imports = ast.program.body
      .filter((statement): statement is t.ImportDeclaration => t.isImportDeclaration(statement))
      .reduce((sum, statement) => sum + Math.max(statement.specifiers.length, 1), 0);

    const reasons: string[] = [];
    if (total > settings.largeFileLines) reasons.push(`${total} lines (limit ${settings.largeFileLines})`);
    if (components.length > settings.largeFileComponents) {
      reasons.push(`${components.length} components (limit ${settings.largeFileComponents})`);
    }
    if (imports > settings.largeFileImports) reasons.push(`${imports} imports (limit ${settings.largeFileImports})`);
    if (reasons.length === 0) return [];

    // Mark the first line that has code.
    let first = 1;
    while (first < total && lines.get(first).trim() === "") first++;
    return [
      {
        message: `This file is large: ${reasons.join(", ")}. Move components and helpers into their own files.`,
        from: lines.start(first),
        to: lines.end(first),
        line: 1,
        endLine: total,
      },
    ];
  },
};
