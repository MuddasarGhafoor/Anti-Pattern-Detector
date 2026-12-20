import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { indentAt, source } from "@/lib/detector/edits";
import type { Fix, Rule, RuleHit, TextEdit } from "@/lib/detector/types";

type ConditionOwner = t.IfStatement | t.WhileStatement | t.DoWhileStatement | t.ForStatement | t.ConditionalExpression;

const ownerLabel: Record<ConditionOwner["type"], string> = {
  IfStatement: "if",
  WhileStatement: "while",
  DoWhileStatement: "do...while",
  ForStatement: "for",
  ConditionalExpression: "ternary",
};

/** Assignments inside a condition, not counting ones inside nested functions. */
function assignmentsIn(test: NodePath): NodePath<t.AssignmentExpression>[] {
  const found: NodePath<t.AssignmentExpression>[] = [];
  if (test.isAssignmentExpression()) found.push(test);
  test.traverse({
    Function(path) {
      path.skip();
    },
    AssignmentExpression(path) {
      found.push(path);
    },
  });
  return found;
}

/** The range of the assignment including its own parentheses, e.g. `(m = re.exec(s))`. */
function rangeWithParens(code: string, node: t.Node) {
  const extra = node.extra as { parenthesized?: boolean; parenStart?: number } | undefined;
  if (!extra?.parenthesized || extra.parenStart === undefined) return { from: node.start!, to: node.end! };
  let close = node.end!;
  while (close < code.length && /\s/.test(code[close])) close++;
  return code[close] === ")" ? { from: extra.parenStart, to: close + 1 } : { from: node.start!, to: node.end! };
}

/** Whether `assignment` is the first thing the condition evaluates (so it can move out). */
function isEvaluatedFirst(test: t.Node, assignment: t.Node) {
  let current = test;
  while (t.isLogicalExpression(current) || t.isBinaryExpression(current)) current = current.left;
  return current === assignment;
}

function operatorOffset(code: string, node: t.AssignmentExpression) {
  return code.indexOf("=", node.left.end!);
}

/** `let x;` on the statement just before the if, when this assignment is the only write to `x`. */
function emptyDeclarationAbove(
  owner: NodePath<t.IfStatement>,
  assignment: NodePath<t.AssignmentExpression>,
): NodePath<t.VariableDeclaration> | null {
  const left = assignment.node.left;
  if (!t.isIdentifier(left) || typeof owner.key !== "number") return null;
  const binding = owner.scope.getBinding(left.name);
  if (!binding || binding.kind !== "let") return null;
  if (binding.constantViolations.length !== 1 || binding.constantViolations[0].node !== assignment.node) return null;
  const declarator = binding.path;
  if (!declarator.isVariableDeclarator() || declarator.node.init) return null;
  const declaration = declarator.parentPath;
  if (!declaration?.isVariableDeclaration() || declaration.node.declarations.length !== 1) return null;
  const previous = owner.getSibling(owner.key - 1);
  return previous.node === declaration.node ? (declaration as NodePath<t.VariableDeclaration>) : null;
}

function buildFix(code: string, owner: NodePath<ConditionOwner>, assignment: NodePath<t.AssignmentExpression>): Fix | undefined {
  const node = assignment.node;
  if (node.operator !== "=") return undefined;
  const right = node.right;

  // `if (x = 5)` is almost always a typo for a comparison.
  if (t.isLiteral(right) && !t.isTemplateLiteral(right)) {
    const at = operatorOffset(code, node);
    return { label: "Compare with ===", edits: [{ from: at, to: at + 1, insert: "===" }] };
  }

  const test = owner.node.test;
  if (!test || !isEvaluatedFirst(test, node)) return undefined;
  const assignmentSource = source(code, node);
  const leftSource = source(code, node.left);
  const inner = rangeWithParens(code, node);

  // if: do the assignment on its own line, then test the variable.
  if (owner.isIfStatement() && owner.inList) {
    // `let item;` right above, never written again: `const item = ...;` instead.
    const declaration = emptyDeclarationAbove(owner, assignment);
    if (declaration) {
      const declarator = declaration.node.declarations[0];
      const semicolon = code[declaration.node.end! - 1] === ";" ? ";" : "";
      return {
        label: "Move the assignment out",
        edits: [
          {
            from: declaration.node.start!,
            to: declaration.node.end!,
            insert: `const ${source(code, declarator.id)} = ${source(code, right)}${semicolon}`,
          },
          { ...inner, insert: leftSource },
        ],
      };
    }
    const indent = indentAt(code, owner.node.start!);
    const edits: TextEdit[] = [
      { from: owner.node.start!, to: owner.node.start!, insert: `${assignmentSource};\n${indent}` },
      { ...inner, insert: leftSource },
    ];
    return { label: "Move the assignment out", edits };
  }

  // while: a for loop runs the assignment before every check, without hiding it in the condition.
  if (owner.isWhileStatement()) {
    const testSource =
      code.slice(test.start!, inner.from) + leftSource + code.slice(inner.to, test.end!);
    return {
      label: "Rewrite as a for loop",
      edits: [
        {
          from: owner.node.start!,
          to: owner.node.body.start!,
          insert: `for (${assignmentSource}; ${testSource}; ${assignmentSource}) `,
        },
      ],
    };
  }
  return undefined;
}

/**
 * Assignment in Conditional Statement: `if (x = y)` assigns instead of comparing. Even when
 * intended, it hides a side effect inside a condition (ESLint: no-cond-assign).
 */
export const assignmentInCondition: Rule = {
  id: "assignment-in-condition",
  detect({ ast, code }) {
    const hits: RuleHit[] = [];

    traverse(ast, {
      "IfStatement|WhileStatement|DoWhileStatement|ForStatement|ConditionalExpression"(path: NodePath<ConditionOwner>) {
        if (!path.node.test) return;
        const test = path.get("test") as NodePath<t.Expression>;
        for (const assignment of assignmentsIn(test)) {
          const target = source(code, assignment.node.left);
          hits.push({
            message: `\`${target}\` is assigned inside the ${ownerLabel[path.node.type]} condition. Did you mean to compare?`,
            from: assignment.node.start!,
            to: assignment.node.end!,
            fix: buildFix(code, path, assignment),
          });
        }
      },
    });
    return hits;
  },
};
