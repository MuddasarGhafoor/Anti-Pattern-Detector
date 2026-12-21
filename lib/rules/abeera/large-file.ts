import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { at, codeList, joinList, linesOf, plural } from "@/lib/detector/guide";
import type { ComponentInfo } from "@/lib/detector/react";
import type { Guide, GuideStep, Rule, RuleContext } from "@/lib/detector/types";

/**
 * Large File: a file with too many lines, components or imports (ReactSniffer thresholds:
 * 218 lines, 2 components, 20 imports). Each component should live in its own file.
 */
export const largeFile: Rule = {
  id: "large-file",
  detect(context) {
    const { ast, lines, components, settings } = context;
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
        guide: fileGuide(context, total, imports),
      },
    ];
  },
};

// ───────────── Step-by-step guide ─────────────

/** The statement directly inside the file that holds a node (`export function A` for A). */
function topStatement(path: NodePath): NodePath<t.Statement> | null {
  const found = path.find((current) => !!current.parentPath?.isProgram());
  return (found as NodePath<t.Statement> | null) ?? null;
}

/** Components declared at the top of the file (not inside another component). */
function topLevelComponents(components: ComponentInfo[]) {
  return components.filter(
    (component) =>
      !components.some(
        (other) =>
          other !== component &&
          other.path.node.start! <= component.path.node.start! &&
          other.path.node.end! >= component.path.node.end! &&
          other.path.node !== component.path.node,
      ),
  );
}

/** `export function A`, `export { A }` and `export default A`. */
function exportsOf(ast: t.File) {
  const named = new Set<string>();
  let defaultName: string | null = null;
  for (const statement of ast.program.body) {
    if (t.isExportNamedDeclaration(statement)) {
      const declaration = statement.declaration;
      if (t.isFunctionDeclaration(declaration) || t.isClassDeclaration(declaration)) {
        if (declaration.id) named.add(declaration.id.name);
      } else if (t.isVariableDeclaration(declaration)) {
        for (const declarator of declaration.declarations) for (const name of Object.keys(t.getBindingIdentifiers(declarator.id))) named.add(name);
      }
      for (const specifier of statement.specifiers) {
        if (t.isExportSpecifier(specifier) && t.isIdentifier(specifier.local)) {
          const exported = t.isIdentifier(specifier.exported) ? specifier.exported.name : specifier.exported.value;
          if (exported === "default") defaultName = specifier.local.name;
          else named.add(specifier.local.name);
        }
      }
    } else if (t.isExportDefaultDeclaration(statement)) {
      const declaration = statement.declaration;
      if ((t.isFunctionDeclaration(declaration) || t.isClassDeclaration(declaration)) && declaration.id) defaultName = declaration.id.name;
      else if (t.isIdentifier(declaration)) defaultName = declaration.name;
      else defaultName = "DefaultExport";
    }
  }
  return { named, defaultName };
}

/** Where a name is used, not counting `export function A`, `export { A }` or `export default A`. */
function usesOf(path: NodePath, name: string) {
  const binding = path.scope.getProgramParent().getBinding(name);
  return (binding?.referencePaths ?? []).filter(
    (reference) =>
      !reference.isExportDeclaration() &&
      !reference.parentPath?.isExportSpecifier() &&
      !reference.parentPath?.isExportDefaultDeclaration(),
  );
}

/** Whether the code has TypeScript syntax (types, interfaces, `as`), so new files should be .tsx. */
function usesTypeScript(ast: t.File) {
  let found = false;
  traverse(ast, {
    enter(path) {
      if (path.node.type.startsWith("TS")) {
        found = true;
        path.stop();
      }
    },
  });
  return found;
}

function within(node: t.Node, outer: t.Node) {
  return node.start! >= outer.start! && node.end! <= outer.end!;
}

/** The import lines a piece of code needs, taken from the file's own imports. */
function importsNeeded(ast: t.File, program: NodePath<t.Program>, outer: t.Node) {
  const needed: string[] = [];
  for (const statement of ast.program.body) {
    if (!t.isImportDeclaration(statement) || statement.importKind === "type") continue;
    const used = statement.specifiers.filter((specifier) =>
      (program.scope.getBinding(specifier.local.name)?.referencePaths ?? []).some((reference) => within(reference.node, outer)),
    );
    if (used.length === 0) continue;
    const defaults = used.find((specifier) => t.isImportDefaultSpecifier(specifier));
    const namespace = used.find((specifier) => t.isImportNamespaceSpecifier(specifier));
    const named = used
      .filter((specifier): specifier is t.ImportSpecifier => t.isImportSpecifier(specifier))
      .map((specifier) => {
        const imported = t.isIdentifier(specifier.imported) ? specifier.imported.name : specifier.imported.value;
        return imported === specifier.local.name ? imported : `${imported} as ${specifier.local.name}`;
      });
    const parts = [defaults?.local.name, namespace ? `* as ${namespace.local.name}` : null, named.length ? `{ ${named.join(", ")} }` : null].filter(Boolean);
    needed.push(`import ${parts.join(", ")} from "${statement.source.value}";`);
  }
  return needed;
}

/** The first line of a declaration, for a sketch: `export function price(value) { … }`. */
function firstLine(code: string, node: t.Node) {
  const [head, ...rest] = code.slice(node.start!, node.end!).replace(/^export\s+(default\s+)?/, "").split("\n");
  if (rest.length === 0) return head;
  return head.trimEnd().endsWith("{") ? `${head.trimEnd()} … }` : `${head.trimEnd()} …`;
}

/** A statement's code, cut down to about 12 lines, with `export` in front. */
function exportedSource(code: string, statement: t.Statement) {
  let text = code.slice(statement.start!, statement.end!);
  if (!t.isExportNamedDeclaration(statement) && !t.isExportDefaultDeclaration(statement)) text = `export ${text}`;
  const lines = text.split("\n");
  if (lines.length <= 12) return text;
  return [...lines.slice(0, 6), "  // …", ...lines.slice(-1)].join("\n");
}

function fileGuide({ ast, code, lines, components, settings }: RuleContext, total: number, imports: number): Guide {
  const extension = usesTypeScript(ast) ? ".tsx" : ".jsx";
  const program = (components[0]?.path.findParent((path) => path.isProgram()) ?? null) as NodePath<t.Program> | null;
  const top = topLevelComponents(components);
  const { named, defaultName } = exportsOf(ast);
  const statementOf = (component: ComponentInfo) => topStatement(component.path);
  const size = (component: ComponentInfo) => component.path.node.end! - component.path.node.start!;

  const facts: string[] = [];
  if (components.length > settings.largeFileComponents) {
    facts.push(
      `${plural(components.length, "component")} (limit ${settings.largeFileComponents}): ${joinList(
        top.slice(0, 6).map((component) => `\`${component.name}\` (${linesOf(lines, component.path.node)})`),
      )}${top.length > 6 ? " and more" : ""}`,
    );
  }
  if (total > settings.largeFileLines) facts.push(`${plural(total, "line")} (limit ${settings.largeFileLines})`);
  if (imports > settings.largeFileImports) facts.push(`${plural(imports, "imported name")} (limit ${settings.largeFileImports})`);

  const steps: GuideStep[] = [
    {
      title: "See what makes the file large",
      text: `This file has ${facts.join("; ")}.`,
      at: top[0] ? at(statementOf(top[0])?.node ?? top[0].path.node) : undefined,
    },
  ];

  // Helpers at the top of the file that aren't components.
  const componentNames = new Set(top.map((component) => component.name));
  const helpers: { name: string; node: t.Statement; users: string[] }[] = [];
  if (program) {
    for (const statement of program.get("body")) {
      const inner = statement.isExportNamedDeclaration() ? statement.get("declaration") : statement;
      if (!inner.node) continue;
      const names = inner.isFunctionDeclaration() && inner.node.id
        ? [inner.node.id.name]
        : inner.isVariableDeclaration()
          ? inner.node.declarations.flatMap((declarator) => Object.keys(t.getBindingIdentifiers(declarator.id)))
          : [];
      for (const name of names) {
        if (componentNames.has(name)) continue;
        const users = top.filter((component) => usesOf(statement, name).some((reference) => within(reference.node, component.path.node)));
        helpers.push({ name, node: statement.node, users: users.map((component) => component.name) });
      }
    }
  }

  if (top.length >= 2 && program) {
    const byDefault = top.find((component) => component.name === defaultName);
    const renderer = [...top].sort(
      (a, b) =>
        top.filter((other) => other !== b && usesOf(program, other.name).some((reference) => within(reference.node, b.path.node))).length -
        top.filter((other) => other !== a && usesOf(program, other.name).some((reference) => within(reference.node, a.path.node))).length,
    )[0];
    const rendersOthers = top.some((other) => other !== renderer && usesOf(program, other.name).some((reference) => within(reference.node, renderer.path.node)));
    const main = byDefault ?? (rendersOthers ? renderer : [...top].sort((a, b) => size(b) - size(a))[0]);
    const why = byDefault ? "it's the default export" : rendersOthers ? "it renders the others" : "it's the largest";
    const others = top.filter((component) => component !== main);

    steps.push({
      title: "Keep one main component here",
      text: `Keep \`${main.name}\` in this file: ${why}. Every other component gets a file of its own.`,
      at: at(main.nameNode),
    });

    const sample = [...others].sort((a, b) => size(a) - size(b))[0];
    const sampleStatement = statementOf(sample)?.node ?? (sample.path.node as t.Statement);
    const own = helpers.filter((helper) => helper.users.length === 1 && helper.users[0] === sample.name);
    const alone = others.flatMap((component) =>
      helpers.filter((helper) => helper.users.length === 1 && helper.users[0] === component.name).map((helper) => `\`${helper.name}\` with \`${component.name}\``),
    );
    steps.push({
      title: "Move each other component to its own file",
      text: `Create ${codeList(others.map((component) => `${component.name}${extension}`))} next to this file. Move each component there with the imports it uses, and export it.${alone.length ? ` Take ${alone.slice(0, 3).join(", ")} too, since only that component uses it.` : ""}`,
      code: [
        `// ${sample.name}${extension}`,
        ...importsNeeded(ast, program, sampleStatement),
        ...(importsNeeded(ast, program, sampleStatement).length ? [""] : []),
        ...own.slice(0, 2).map((helper) => firstLine(code, helper.node)),
        ...(own.length ? [""] : []),
        exportedSource(code, sampleStatement),
      ].join("\n"),
      at: { from: sampleStatement.start!, to: sampleStatement.end! },
    });

    const usedHere = others.filter((component) => usesOf(program, component.name).length > 0);
    const exported = others.filter((component) => !usedHere.includes(component) && (named.has(component.name) || defaultName === component.name));
    const unused = others.filter((component) => !usedHere.includes(component) && !exported.includes(component));
    const importLines = [...usedHere, ...exported].map((component) => `import { ${component.name} } from "./${component.name}";`);
    const notes: string[] = [];
    if (usedHere.length) notes.push(`This file renders ${codeList(usedHere.map((component) => component.name))}, so import ${usedHere.length === 1 ? "it" : "them"} from the new ${usedHere.length === 1 ? "file" : "files"}.`);
    if (exported.length) notes.push(`Files that imported ${codeList(exported.map((component) => component.name))} from this file now import ${exported.length === 1 ? "it" : "them"} from ${codeList(exported.map((component) => `./${component.name}`))}.`);
    if (unused.length) notes.push(`${codeList(unused.map((component) => component.name))} ${unused.length === 1 ? "isn't" : "aren't"} used or exported, so you may be able to delete ${unused.length === 1 ? "it" : "them"} instead.`);
    steps.push({
      title: "Import them where they're used",
      text: notes.join(" "),
      code: importLines.length ? importLines.join("\n") : undefined,
      at: at(main.nameNode),
    });
  } else {
    // One or two components, but too many lines: move what isn't the component.
    const big = [...helpers].sort((a, b) => b.node.end! - b.node.start! - (a.node.end! - a.node.start!)).slice(0, 4);
    if (big.length && total > settings.largeFileLines) {
      steps.push({
        title: "Move helpers and constants out",
        text: `${codeList(big.map((helper) => helper.name))} ${big.length === 1 ? "isn't a component" : "aren't components"}. Put ${big.length === 1 ? "it" : "them"} in a separate module (for example \`utils.js\` or \`constants.js\`) and import what the component needs.`,
        code: `// utils.js\n${big.map((helper) => `export ${firstLine(code, helper.node)}`).join("\n")}`,
        at: { from: big[0].node.start!, to: big[0].node.end! },
      });
    }
    const largest = [...top].sort((a, b) => size(b) - size(a))[0];
    if (largest && total > settings.largeFileLines) {
      steps.push({
        title: `Split ${largest.name} into smaller components`,
        text: `\`${largest.name}\` takes up ${plural(largest.endLine - largest.startLine + 1, "line")} (${linesOf(lines, largest.path.node)}). Move its big blocks of JSX and its logic into smaller components and custom hooks, each in its own file.`,
        at: at(largest.nameNode),
      });
    }
  }

  const shared = helpers.filter((helper) => helper.users.length >= 2);
  if (shared.length) {
    steps.push({
      title: "Move shared helpers",
      text: `${codeList(shared.map((helper) => helper.name))} ${shared.length === 1 ? "is" : "are"} used by several components (${codeList([...new Set(shared.flatMap((helper) => helper.users))])}). Put ${shared.length === 1 ? "it" : "them"} in a module such as \`utils.js\` and import ${shared.length === 1 ? "it" : "them"} in each file.`,
      code: `// utils.js\n${shared
        .slice(0, 3)
        .map((helper) => `export ${firstLine(code, helper.node)}`)
        .join("\n")}`,
      at: { from: shared[0].node.start!, to: shared[0].node.end! },
    });
  }

  if (imports > settings.largeFileImports) {
    const importNodes = ast.program.body.filter((statement) => t.isImportDeclaration(statement));
    steps.push({
      title: "Trim the imports",
      text: `This file imports ${plural(imports, "name")} (limit ${settings.largeFileImports}). After moving code out, keep only the imports this file still uses. Many names from one module can come in as one object (\`import * as icons from "…"\`).`,
      at: importNodes.length ? { from: importNodes[0].start!, to: importNodes.at(-1)!.end! } : undefined,
    });
  }

  steps.push({
    title: "Check again",
    text: `The finding goes away once the file has at most ${plural(settings.largeFileComponents, "component")}, ${plural(settings.largeFileLines, "line")} and ${plural(settings.largeFileImports, "imported name")}.`,
  });
  return { id: "large-file", steps };
}
