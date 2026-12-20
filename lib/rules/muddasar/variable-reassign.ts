import traverse, { type Binding, type NodePath, type Scope } from "@babel/traverse";
import * as t from "@babel/types";
import { capitalize, uniqueName, valueKind, type ValueKind } from "@/lib/detector/ast";
import { removeNode } from "@/lib/detector/edits";
import type { Fix, Rule, RuleHit, TextEdit } from "@/lib/detector/types";

const kindSuffix: Partial<Record<ValueKind, string>> = {
  string: "Text",
  number: "Number",
  boolean: "Flag",
  array: "List",
  object: "Data",
  function: "Fn",
  regexp: "Pattern",
  jsx: "Element",
};

const kindLabel: Record<ValueKind, string> = {
  string: "a string",
  number: "a number",
  bigint: "a BigInt",
  boolean: "a boolean",
  null: "null",
  undefined: "undefined",
  array: "an array",
  object: "an object",
  function: "a function",
  regexp: "a regular expression",
  jsx: "JSX",
  class: "a class",
};

/** Assignments in a for loop's head (`i = 0`, `i = i + 1`) are normal loop counters. */
function isLoopHead(path: NodePath) {
  let current = path;
  while (current.parentPath) {
    const parent = current.parentPath;
    if (parent.isForStatement()) return current.key === "init" || current.key === "update";
    if (parent.isStatement()) return false;
    current = parent;
  }
  return false;
}

/**
 * Renames the variable from the reassignment onwards, so the new value gets its own name:
 * `total = "Total: " + total;` → `const totalText = "Total: " + total;`
 */
function renameFix(code: string, binding: Binding, violation: NodePath, newName: string): Fix | undefined {
  const statement = violation.parentPath;
  if (!statement || !statement.inList) return undefined;
  if (violation.isAssignmentExpression() && !statement.isExpressionStatement()) return undefined;

  // The reassignment must sit in the same block as the original declaration.
  const declaringBlock =
    binding.kind === "param"
      ? (binding.scope.path.node as t.Function).body
      : binding.path.parentPath?.parentPath?.node;
  if (statement.parentPath?.node !== declaringBlock) return undefined;

  const statementEnd = statement.node.end!;
  if (binding.constantViolations.some((other) => other !== violation && other.node.start! > statementEnd)) return undefined;

  const ownFunction = statement.getFunctionParent();

  // The first value is never read: declare the variable where it gets its real value instead.
  const declaration = binding.path.parentPath;
  if (
    violation.isAssignmentExpression() &&
    binding.kind !== "param" &&
    declaration?.isVariableDeclaration() &&
    declaration.node.declarations.length === 1 &&
    binding.referencePaths.every((reference) => reference.node.start! > statementEnd) &&
    valueKind((binding.path.node as t.VariableDeclarator).init) !== null
  ) {
    return {
      label: `Declare \`${binding.identifier.name}\` where it gets its value`,
      edits: [
        removeNode(code, declaration.node),
        { from: violation.node.start!, to: violation.node.start!, insert: "const " },
      ],
    };
  }

  const edits: TextEdit[] = [];
  for (const reference of binding.referencePaths) {
    const start = reference.node.start!;
    if (start < statement.node.start!) {
      // A closure created earlier might run later and expect the new value.
      if (reference.getFunctionParent() !== ownFunction) return undefined;
      continue;
    }
    if (start <= statementEnd) continue;
    if (reference.parentPath?.isExportSpecifier()) return undefined;
    const property = reference.parentPath;
    if (property?.isObjectProperty({ shorthand: true })) {
      edits.push({ from: property.node.start!, to: property.node.end!, insert: `${binding.identifier.name}: ${newName}` });
    } else {
      edits.push({ from: start, to: reference.node.end!, insert: newName });
    }
  }

  if (violation.isAssignmentExpression()) {
    edits.push({ from: violation.node.start!, to: violation.node.right.start!, insert: `const ${newName} = ` });
    // That was the only write, so the original `let` can become `const`.
    if (
      binding.kind === "let" &&
      binding.constantViolations.length === 1 &&
      declaration?.isVariableDeclaration() &&
      declaration.node.declarations.length === 1 &&
      (binding.path.node as t.VariableDeclarator).init &&
      code.startsWith("let", declaration.node.start!)
    ) {
      edits.push({ from: declaration.node.start!, to: declaration.node.start! + 3, insert: "const" });
    }
  } else if (violation.isVariableDeclarator() && t.isIdentifier(violation.node.id)) {
    edits.push({ from: violation.node.id.start!, to: violation.node.id.end!, insert: newName });
  } else {
    return undefined;
  }
  return { label: `Use a new variable \`${newName}\``, edits };
}

function checkBinding(binding: Binding, code: string, hits: RuleHit[]) {
  const name = binding.identifier.name;
  const violations = [...binding.constantViolations].sort((a, b) => a.node.start! - b.node.start!);
  if (violations.length === 0) return;

  if (binding.kind === "param") {
    for (const violation of violations) {
      if (!(violation.isAssignmentExpression() || violation.isUpdateExpression())) continue;
      const simple = violation.isAssignmentExpression({ operator: "=" }) && t.isIdentifier(violation.node.left);
      const newKind = simple ? valueKind((violation.node as t.AssignmentExpression).right) : null;
      const newName = uniqueName(newKind && kindSuffix[newKind] ? `${name}${kindSuffix[newKind]}` : `new${capitalize(name)}`, code);
      hits.push({
        message: `The parameter \`${name}\` is reassigned. Give the new value its own variable so \`${name}\` keeps meaning what was passed in.`,
        from: violation.node.start!,
        to: violation.node.end!,
        fix: simple ? renameFix(code, binding, violation, newName) : undefined,
      });
    }
    return;
  }

  if (binding.kind === "hoisted") {
    for (const violation of violations) {
      if (!violation.isAssignmentExpression()) continue;
      hits.push({
        message: `The function \`${name}\` is overwritten with a new value. Use a separate name.`,
        from: violation.node.start!,
        to: violation.node.end!,
      });
    }
    return;
  }

  if (binding.kind !== "let" && binding.kind !== "var") return;
  const declarator = binding.path.node as t.VariableDeclarator;
  let previous: ValueKind | null | "unset" = declarator.init ? valueKind(declarator.init) : "unset";

  for (const violation of violations) {
    if (violation.isVariableDeclarator()) {
      const newKind = valueKind(violation.node.init);
      const newName = uniqueName(newKind && kindSuffix[newKind] ? `${name}${kindSuffix[newKind]}` : `new${capitalize(name)}`, code);
      hits.push({
        message: `\`${name}\` is declared again with \`var\` in the same scope, reusing the name for a second value.`,
        from: violation.node.start!,
        to: violation.node.end!,
        fix: renameFix(code, binding, violation, newName),
      });
      previous = newKind;
      continue;
    }
    if (!violation.isAssignmentExpression({ operator: "=" }) || !t.isIdentifier(violation.node.left) || isLoopHead(violation)) {
      continue;
    }

    const newKind = valueKind(violation.node.right);
    if (previous === "unset") {
      previous = newKind;
      continue;
    }
    const empty = (kind: ValueKind | null) => kind === "null" || kind === "undefined";
    if (previous && newKind && previous !== newKind && !empty(previous) && !empty(newKind)) {
      const newName = uniqueName(`${name}${kindSuffix[newKind] ?? "Value"}`, code);
      hits.push({
        message: `\`${name}\` held ${kindLabel[previous]}, then it's reassigned ${kindLabel[newKind]}. One variable is being reused for different data.`,
        from: violation.node.start!,
        to: violation.node.end!,
        fix: renameFix(code, binding, violation, newName),
      });
    }
    previous = newKind;
  }
}

/**
 * Variable Re-assign: one variable reused in the same scope for different purposes
 * (Saboury et al., 2017). Flags reassigned parameters, `var` redeclarations, and variables
 * that switch to a different kind of value (e.g. a number, then a string).
 */
export const variableReassign: Rule = {
  id: "variable-reassign",
  detect({ ast, code }) {
    const hits: RuleHit[] = [];
    const seen = new Set<Scope>();

    traverse(ast, {
      Scopable(path) {
        if (seen.has(path.scope)) return;
        seen.add(path.scope);
        for (const binding of Object.values(path.scope.bindings)) checkBinding(binding, code, hits);
      },
    });
    return hits;
  },
};
