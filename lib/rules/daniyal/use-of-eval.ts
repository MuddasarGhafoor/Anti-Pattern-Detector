import { parse, parseExpression } from "@babel/parser";
import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain } from "@/lib/detector/ast";
import { source } from "@/lib/detector/edits";
import type { Fix, Rule, RuleHit } from "@/lib/detector/types";

const globalObjects = new Set(["window", "globalThis", "self", "global"]);
const timers = new Set(["setTimeout", "setInterval", "setImmediate"]);

/** The text of a string literal or a template literal without `${}` parts. */
function staticString(node: t.Node | undefined): string | null {
  if (t.isStringLiteral(node)) return node.value;
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) return node.quasis[0].value.cooked ?? null;
  return null;
}

function parsesAsExpression(text: string) {
  try {
    parseExpression(text, { plugins: ["jsx"] });
    return true;
  } catch {
    return false;
  }
}

function parsesAsStatements(text: string) {
  try {
    parse(text, { plugins: ["jsx"], allowReturnOutsideFunction: true });
    return true;
  } catch {
    return false;
  }
}

/** Whether `name` refers to the global (not a local variable with the same name). */
function isGlobal(path: NodePath, name: string) {
  return !path.scope.hasBinding(name, { noGlobals: true });
}

/** What kind of eval this call is, or null. */
function classify(path: NodePath<t.CallExpression | t.NewExpression>): "eval" | "function" | "timer" | null {
  const callee = path.node.callee;
  const chain = memberChain(callee);
  if (!chain) return null;
  const name = chain.at(-1)!;
  const viaGlobal = chain.length === 2 && globalObjects.has(chain[0]);
  if (chain.length === 1 && !isGlobal(path, name)) return null;
  if (chain.length > 2 || (chain.length === 2 && !viaGlobal)) return null;

  if (name === "eval" || name === "execScript") return path.isCallExpression() ? "eval" : null;
  if (name === "Function") return "function";
  if (timers.has(name)) {
    const first = path.node.arguments[0];
    if (staticString(first) !== null) return "timer";
    if (t.isBinaryExpression(first, { operator: "+" }) && (t.isStringLiteral(first.left) || t.isStringLiteral(first.right))) {
      return "timer";
    }
  }
  return null;
}

function evalFix(code: string, path: NodePath<t.CallExpression>): Fix | undefined {
  const [argument] = path.node.arguments;
  if (!argument || path.node.arguments.length !== 1) return undefined;

  // eval("(" + json + ")") and eval(jsonText) were the old way to read JSON.
  if (t.isBinaryExpression(argument, { operator: "+" }) && t.isBinaryExpression(argument.left, { operator: "+" })) {
    const open = argument.left.left;
    const close = argument.right;
    if (t.isStringLiteral(open, { value: "(" }) && t.isStringLiteral(close, { value: ")" })) {
      return {
        label: "Use JSON.parse",
        edits: [{ from: path.node.start!, to: path.node.end!, insert: `JSON.parse(${source(code, argument.left.right)})` }],
        caution: "Only correct when the string holds JSON data.",
      };
    }
  }
  if (t.isIdentifier(argument) && /json/i.test(argument.name)) {
    return {
      label: "Use JSON.parse",
      edits: [{ from: path.node.start!, to: path.node.end!, insert: `JSON.parse(${argument.name})` }],
      caution: "Only correct when the string holds JSON data.",
    };
  }

  // eval("2 + 2") with fixed code: just write the code.
  const text = staticString(argument);
  if (text === null) return undefined;
  if (parsesAsExpression(text)) {
    const plain = path.parentPath.isExpressionStatement() || path.parentPath.isVariableDeclarator() || path.parentPath.isReturnStatement();
    return {
      label: "Inline the code",
      edits: [{ from: path.node.start!, to: path.node.end!, insert: plain ? text : `(${text})` }],
    };
  }
  if (path.parentPath.isExpressionStatement() && parsesAsStatements(text)) {
    return { label: "Inline the code", edits: [{ from: path.parentPath.node.start!, to: path.parentPath.node.end!, insert: text }] };
  }
  return undefined;
}

function functionFix(code: string, path: NodePath<t.CallExpression | t.NewExpression>): Fix | undefined {
  const args = path.node.arguments;
  const texts = args.map((arg) => staticString(arg));
  if (texts.some((text) => text === null)) return undefined;
  const body = (texts.pop() ?? "") as string;
  const params = (texts as string[]).join(", ");
  const replacement = `function (${params}) {\n  ${body}\n}`;
  if (!parsesAsExpression(`(${replacement})`)) return undefined;
  return { label: "Write a real function", edits: [{ from: path.node.start!, to: path.node.end!, insert: `(${replacement})` }] };
}

function timerFix(path: NodePath<t.CallExpression | t.NewExpression>): Fix | undefined {
  const first = path.node.arguments[0];
  const text = staticString(first);
  if (text === null) return undefined;
  const callback = parsesAsExpression(text) ? `() => ${text}` : parsesAsStatements(text) ? `() => { ${text} }` : null;
  if (!callback) return undefined;
  return { label: "Pass a function", edits: [{ from: first.start!, to: first.end!, insert: callback }] };
}

/**
 * Use of eval(): eval, new Function() and string timers run text as code. That is slow,
 * blocks optimisations and opens the door to code injection (ESLint: no-eval, no-implied-eval).
 */
export const useOfEval: Rule = {
  id: "use-of-eval",
  detect({ ast, code }) {
    const hits: RuleHit[] = [];

    traverse(ast, {
      "CallExpression|NewExpression"(path: NodePath<t.CallExpression | t.NewExpression>) {
        const kind = classify(path);
        if (!kind) return;
        const message =
          kind === "eval"
            ? "`eval()` runs a string as code. It's slow and unsafe with any outside input."
            : kind === "function"
              ? "`new Function()` builds code from strings, which is eval() in disguise."
              : "Passing a string to a timer makes it eval() the string. Pass a function instead.";
        const fix =
          kind === "eval"
            ? evalFix(code, path as NodePath<t.CallExpression>)
            : kind === "function"
              ? functionFix(code, path)
              : timerFix(path);
        hits.push({ message, from: path.node.start!, to: path.node.end!, fix });
      },
    });
    return hits;
  },
};
