import * as t from "@babel/types";
import type { TextEdit } from "@/lib/detector/types";

/**
 * How to call a React hook in this file, plus any import edit needed to make it available.
 * Follows the file's style: `useState(...)` with a named import, or `React.useState(...)`.
 */
export function hookAccess(ast: t.File, code: string, hook: string): { callee: string; edits: TextEdit[] } {
  const program = ast.program;
  const reactImport = program.body.find(
    (statement): statement is t.ImportDeclaration => t.isImportDeclaration(statement) && statement.source.value === "react",
  );

  if (reactImport) {
    const named = reactImport.specifiers.filter((specifier): specifier is t.ImportSpecifier => t.isImportSpecifier(specifier));
    if (named.some((specifier) => t.isIdentifier(specifier.imported, { name: hook }))) {
      const local = named.find((specifier) => t.isIdentifier(specifier.imported, { name: hook }))!.local.name;
      return { callee: local, edits: [] };
    }
    const namespace = reactImport.specifiers.find((specifier) => t.isImportNamespaceSpecifier(specifier));
    if (namespace) return { callee: `${namespace.local.name}.${hook}`, edits: [] };

    if (named.length > 0) {
      const last = named.at(-1)!;
      return { callee: hook, edits: [{ from: last.end!, to: last.end!, insert: `, ${hook}` }] };
    }
    const fallback = reactImport.specifiers.find((specifier) => t.isImportDefaultSpecifier(specifier));
    if (fallback) {
      // Hooks are already called as React.useX here? Keep that style.
      if (new RegExp(`\\b${fallback.local.name}\\.use[A-Z]`).test(code)) return { callee: `${fallback.local.name}.${hook}`, edits: [] };
      return { callee: hook, edits: [{ from: fallback.end!, to: fallback.end!, insert: `, { ${hook} }` }] };
    }
  }

  if (/\bReact\.use[A-Z]/.test(code)) return { callee: `React.${hook}`, edits: [] };
  const at = program.directives.at(-1)?.end ?? 0;
  // Same quotes as the file, and a blank line before the code when there were no imports.
  const single = (code.match(/'[^'\n]*'/g) ?? []).length > (code.match(/"[^"\n]*"/g) ?? []).length;
  const statement = `import { ${hook} } from ${single ? "'react'" : '"react"'};`;
  const gap = t.isImportDeclaration(program.body[0]) ? "\n" : "\n\n";
  return {
    callee: hook,
    edits: [{ from: at, to: at, insert: at === 0 ? `${statement}${gap}` : `\n${statement}` }],
  };
}
