import traverse, { type Binding, type NodePath, type Scope } from "@babel/traverse";
import * as t from "@babel/types";
import { isTypePosition } from "@/lib/detector/ast";
import { indentAt, lineStartOf, removalRange, source } from "@/lib/detector/edits";
import type { LineIndex } from "@/lib/detector/lines";
import type { Fix, Rule, RuleHit } from "@/lib/detector/types";

/** The statement to move: the declaration itself (or its `export` wrapper). */
function declarationStatement(binding: Binding): NodePath<t.Statement> | null {
  let path: NodePath | null = binding.path;
  if (path.isVariableDeclarator()) {
    const declaration = path.parentPath as NodePath<t.VariableDeclaration>;
    if (declaration.node.declarations.length !== 1) return null;
    path = declaration;
  }
  if (!path.isStatement()) return null;
  if (path.parentPath?.isExportNamedDeclaration()) path = path.parentPath;
  return path.inList ? (path as NodePath<t.Statement>) : null;
}

/** The statement in `block` that contains `inner`. */
function statementIn(block: NodePath, inner: NodePath): NodePath | null {
  let current: NodePath | null = inner;
  while (current && current.parentPath && current.parentPath.node !== block.node) current = current.parentPath;
  return current?.parentPath?.node === block.node ? current : null;
}

/** Whether everything the declaration needs is already available at `target`. */
function dependenciesReady(statement: NodePath, target: NodePath, own: string): boolean {
  let ready = true;
  statement.traverse({
    ReferencedIdentifier(path) {
      const name = (path.node as t.Identifier).name;
      if (name === own || isTypePosition(path)) return;
      const binding = path.scope.getBinding(name);
      if (!binding || binding.kind === "hoisted" || binding.kind === "module") return;
      // Declared inside the moved statement itself (e.g. a parameter): fine.
      if (binding.identifier.start! >= statement.node.start! && binding.identifier.end! <= statement.node.end!) return;
      if (binding.identifier.start! > target.node.start!) {
        ready = false;
        path.stop();
      }
    },
  });
  return ready;
}

function moveFix(code: string, binding: Binding, firstUse: NodePath): Fix | undefined {
  const statement = declarationStatement(binding);
  if (!statement) return undefined;
  const target = statementIn(statement.parentPath!, firstUse);
  if (!target || target.node.start! >= statement.node.start!) return undefined;
  if (binding.kind !== "hoisted" && !dependenciesReady(statement, target, binding.identifier.name)) return undefined;

  const text = source(code, statement.node);
  const indent = indentAt(code, target.node.start!);
  const at = lineStartOf(code, target.node.start!);
  const removal = removalRange(code, statement.node.start!, statement.node.end!);
  // A moved function or class keeps a blank line after it.
  const gap = text.includes("\n") ? "\n\n" : "\n";
  return {
    label: "Move the declaration up",
    edits: [
      { from: at, to: at, insert: `${indent}${text}${gap}` },
      { ...removal, insert: "" },
    ],
    caution: binding.kind === "hoisted" ? undefined : "Check that the value doesn't depend on code that used to run before it.",
  };
}

function describe(binding: Binding) {
  switch (binding.kind) {
    case "var":
      return "Because of hoisting it is `undefined` there.";
    case "hoisted":
      return "It works because of hoisting, but the code reads out of order.";
    default:
      return "This throws a ReferenceError (temporal dead zone).";
  }
}

function checkBinding(binding: Binding, code: string, lines: LineIndex, hits: RuleHit[]) {
  if (!["var", "let", "const", "hoisted"].includes(binding.kind)) return;
  const declaredAt = binding.identifier.start!;
  const declaredLine = lines.lineAt(declaredAt);
  const ownFunction = binding.scope.getFunctionParent();
  const name = binding.identifier.name;

  const early = [...binding.referencePaths, ...binding.constantViolations]
    .filter((path) => path.node.start! < declaredAt && path !== binding.path)
    // `export function f() {}` registers the export itself as a use; it contains the declaration.
    .filter((path) => !(path.node.start! <= declaredAt && binding.identifier.end! <= path.node.end!))
    // Uses inside a nested function usually run later, after the declaration.
    .filter((path) => path.scope.getFunctionParent() === ownFunction)
    .filter((path) => !isTypePosition(path))
    .sort((a, b) => a.node.start! - b.node.start!);
  if (early.length === 0) return;

  const fix = moveFix(code, binding, early[0]);
  for (const path of early) {
    const node = path.isAssignmentExpression() ? path.node.left : path.node;
    hits.push({
      message: `\`${name}\` is used before it's declared on line ${declaredLine}. ${describe(binding)}`,
      from: node.start!,
      to: node.end!,
      fix,
    });
  }
}

/**
 * Use Before Define: reading a variable or calling a function above its declaration.
 * With let/const it crashes; with var it's silently undefined (ESLint: no-use-before-define).
 */
export const useBeforeDefine: Rule = {
  id: "use-before-define",
  detect({ ast, code, lines }) {
    const hits: RuleHit[] = [];
    const seen = new Set<Scope>();
    traverse(ast, {
      Scopable(path) {
        if (seen.has(path.scope)) return;
        seen.add(path.scope);
        for (const binding of Object.values(path.scope.bindings)) checkBinding(binding, code, lines, hits);
      },
    });
    return hits;
  },
};
