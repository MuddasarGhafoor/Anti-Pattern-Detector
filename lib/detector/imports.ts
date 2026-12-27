import * as t from "@babel/types";
import type { TextEdit } from "@/lib/detector/types";

/** Whether the file uses require() instead of import. */
function usesRequire(ast: t.File, code: string) {
  const isModule = ast.program.body.some((statement) => t.isImportDeclaration(statement) || t.isExportDeclaration(statement));
  return !isModule && /\brequire\s*\(|\bmodule\.exports\b/.test(code);
}

/** The quotes most strings in the file use. */
export function quoteFor(code: string) {
  const single = (code.match(/'[^'\n]*'/g) ?? []).length;
  return single > (code.match(/"[^"\n]*"/g) ?? []).length ? "'" : '"';
}

/** `const x = require("source")` at the top of the file. */
function requireDeclaration(ast: t.File, sources: string[]) {
  for (const statement of ast.program.body) {
    if (!t.isVariableDeclaration(statement)) continue;
    for (const { id, init } of statement.declarations) {
      if (!t.isCallExpression(init) || !t.isIdentifier(init.callee, { name: "require" })) continue;
      const [source] = init.arguments;
      if (t.isStringLiteral(source) && sources.includes(source.value)) return id;
    }
  }
  return null;
}

/**
 * How to call functions from a module in this file, and the import edit that makes them available
 * (none when they already are). Follows the file's style: named imports, `React.memo` or require().
 */
export function importAccess(
  ast: t.File,
  code: string,
  /** Names of the module; the first one is used for a new import. */
  sources: string[],
  names: string[],
): { local: (name: string) => string; edits: TextEdit[] } {
  const locals = new Map<string, string>();
  const finish = (edits: TextEdit[]) => ({
    local: (name: string) => locals.get(name) ?? name,
    edits: edits.map((edit) => ({ ...edit, shared: true as const })),
  });

  const declaration = ast.program.body.find(
    (statement): statement is t.ImportDeclaration =>
      t.isImportDeclaration(statement) && statement.importKind !== "type" && sources.includes(statement.source.value),
  );
  if (declaration) {
    const named = declaration.specifiers.filter((specifier): specifier is t.ImportSpecifier => t.isImportSpecifier(specifier));
    for (const specifier of named) {
      if (t.isIdentifier(specifier.imported)) locals.set(specifier.imported.name, specifier.local.name);
    }
    const missing = names.filter((name) => !locals.has(name));
    if (missing.length === 0) return finish([]);

    const namespace = declaration.specifiers.find((specifier) => t.isImportNamespaceSpecifier(specifier));
    const fallback = declaration.specifiers.find((specifier) => t.isImportDefaultSpecifier(specifier));
    // `import * as React` or a file that already writes React.useState: keep that style.
    const prefix =
      namespace?.local.name ??
      (fallback && named.length === 0 && new RegExp(`\\b${fallback.local.name}\\.[a-z]\\w*\\(`).test(code) ? fallback.local.name : null);
    if (prefix) {
      for (const name of missing) locals.set(name, `${prefix}.${name}`);
      return finish([]);
    }
    if (named.length > 0) return finish([{ from: named.at(-1)!.end!, to: named.at(-1)!.end!, insert: `, ${missing.join(", ")}` }]);
    if (fallback) return finish([{ from: fallback.end!, to: fallback.end!, insert: `, { ${missing.join(", ")} }` }]);
  }

  const required = requireDeclaration(ast, sources);
  if (t.isIdentifier(required)) {
    for (const name of names) locals.set(name, `${required.name}.${name}`);
    return finish([]);
  }
  if (t.isObjectPattern(required)) {
    for (const property of required.properties) {
      if (t.isObjectProperty(property) && t.isIdentifier(property.key) && t.isIdentifier(property.value)) {
        locals.set(property.key.name, property.value.name);
      }
    }
    const missing = names.filter((name) => !locals.has(name));
    const last = required.properties.at(-1);
    if (missing.length === 0) return finish([]);
    if (last) return finish([{ from: last.end!, to: last.end!, insert: `, ${missing.join(", ")}` }]);
  }

  // A script that uses the global React (from a CDN).
  if (sources.includes("react") && !declaration && /\bReact\.[a-z]\w*\(/.test(code)) {
    for (const name of names) locals.set(name, `React.${name}`);
    return finish([]);
  }

  return finish([newImport(ast, code, `{ ${names.join(", ")} }`, sources[0])]);
}

/** Adds `import what from "module"` (or a require) at the top of the file. */
export function newImport(ast: t.File, code: string, what: string, from: string): TextEdit {
  const quote = quoteFor(code);
  const cjs = usesRequire(ast, code);
  const statement = cjs ? `const ${what} = require(${quote}${from}${quote});` : `import ${what} from ${quote}${from}${quote};`;
  const at = ast.program.directives.at(-1)?.end ?? ast.program.body[0]?.start ?? 0;
  if (at > 0 && ast.program.directives.length > 0) return { from: at, to: at, insert: `\n${statement}`, shared: true };
  const first = ast.program.body[0];
  const joins = cjs ? t.isVariableDeclaration(first) && /require\s*\(/.test(code.slice(first.start!, first.end!)) : t.isImportDeclaration(first);
  // Comments above the first statement (a license, "@ts-check") stay on top.
  return { from: at, to: at, insert: `${statement}${joins ? "\n" : "\n\n"}`, shared: true };
}

export const reactAccess = (ast: t.File, code: string, names: string[]) => importAccess(ast, code, ["react"], names);
