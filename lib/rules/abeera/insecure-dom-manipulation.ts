import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { calleeName, keyName, memberChain, staticString, unwrap, valueKind } from "@/lib/detector/ast";
import { functionOf, returnedValues } from "@/lib/detector/promises";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type HtmlSink = {
  /** The assignment or call that writes the HTML. */
  node: t.AssignmentExpression | t.CallExpression | t.ObjectProperty;
  kind: "innerHTML" | "outerHTML" | "insertAdjacentHTML" | "write" | "react";
  /** Whether the text has HTML tags of its own. Then only the values in it need escaping. */
  hasMarkup: boolean;
  /** The values that go in the page as they are. */
  parts: t.Expression[];
  /** The value is HTML by its name (`bodyHtml`, `marked.parse(…)`): cleaning keeps it that way. */
  isHtml: boolean;
};

type Content = { hasMarkup: boolean; parts: t.Expression[] };

const cleaners = /(sanitize|escape|encode|purify|clean)/i;
const listMethods = new Set(["filter", "slice", "sort", "toSorted", "reverse", "toReversed", "concat", "trim"]);

const htmlNames = /(html|markup|markdown|marked|showdown|svg)/i;
/** The names in a value: `marked.parse(text)` → "marked.parse". */
const nameOf = (node: t.Expression) => (memberChain(t.isCallExpression(node) ? node.callee : node) ?? []).join(".");

/** Reads what ends up as HTML: whether it has tags, and which values in it nobody checked. */
function readContent(node: t.Node, path: NodePath, seen = new Set<t.Node>()): Content {
  const value = unwrap(node);
  const merge = (nodes: (t.Node | null | undefined)[], from = path): Content => {
    const all = nodes.filter((item) => item != null).map((item) => readContent(item, from, seen));
    return { hasMarkup: all.some((item) => item.hasMarkup), parts: all.flatMap((item) => item.parts) };
  };
  const nothing: Content = { hasMarkup: false, parts: [] };
  const unknown: Content = { hasMarkup: false, parts: [value as t.Expression] };
  if (seen.has(value)) return nothing;
  seen.add(value);

  const text = staticString(value);
  if (text !== null) return { hasMarkup: /<\/?[a-z!]/i.test(text), parts: [] };
  if (t.isTemplateLiteral(value)) {
    const inside = merge(value.expressions);
    return { ...inside, hasMarkup: inside.hasMarkup || value.quasis.some((quasi) => /<\/?[a-z!]/i.test(quasi.value.raw)) };
  }
  if (t.isBinaryExpression(value, { operator: "+" })) return merge([value.left, value.right]);
  if (t.isConditionalExpression(value)) return merge([value.consequent, value.alternate]);
  if (t.isLogicalExpression(value)) return merge(value.operator === "&&" ? [value.right] : [value.left, value.right]);
  if (t.isArrayExpression(value)) return merge(value.elements);

  if (t.isCallExpression(value)) {
    const name = calleeName(value.callee) ?? (t.isMemberExpression(value.callee) ? keyName(value.callee.property) : null) ?? "";
    if (cleaners.test(name) || (memberChain(value.callee) ?? []).some((part) => cleaners.test(part))) return nothing;
    if (t.isMemberExpression(value.callee)) {
      // rows.map((row) => `<li>${row}</li>`).join("")
      if (name === "join" || listMethods.has(name)) {
        const inside = readContent(value.callee.object, path, seen);
        return inside.hasMarkup ? inside : unknown;
      }
      const [callback] = value.arguments;
      if ((name === "map" || name === "flatMap") && (t.isArrowFunctionExpression(callback) || t.isFunctionExpression(callback))) {
        const inside = t.isBlockStatement(callback.body) ? merge(blockReturns(callback.body)) : readContent(callback.body, path, seen);
        return inside.hasMarkup ? inside : unknown;
      }
    }
    if (t.isIdentifier(value.callee)) {
      const binding = path.scope.getBinding(value.callee.name);
      const fn = binding ? functionOf(binding.path) : null;
      if (fn) {
        const inside = merge(returnedValues(fn).map((item) => item.argument), fn);
        if (inside.hasMarkup || inside.parts.length === 0) return inside;
      }
    }
    return valueKind(value) === "number" ? nothing : unknown;
  }

  if (t.isIdentifier(value)) {
    const binding = path.scope.getBinding(value.name);
    if (binding?.path.isVariableDeclarator() && t.isIdentifier(binding.path.node.id)) {
      const changes = binding.constantViolations.map((change) => (change.isAssignmentExpression() ? change.node.right : null));
      const values = [binding.path.node.init, ...changes];
      if (values.every((item) => item === undefined || item === null || t.isExpression(item))) {
        const inside = merge(values, binding.path);
        if (inside.hasMarkup || (inside.parts.length === 0 && values.some(Boolean))) return inside;
      }
    }
    return unknown;
  }
  const kind = valueKind(value);
  return kind === "number" || kind === "boolean" || kind === "null" || kind === "undefined" ? nothing : unknown;
}

function blockReturns(block: t.BlockStatement): (t.Expression | null | undefined)[] {
  const found: (t.Expression | null | undefined)[] = [];
  const walk = (node: t.Node) => {
    if (t.isReturnStatement(node)) found.push(node.argument);
    if (t.isFunction(node) || t.isClass(node)) return;
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      for (const item of Array.isArray(child) ? child : [child]) if (item && typeof item === "object" && "type" in item) walk(item as t.Node);
    }
  };
  walk(block);
  return found;
}

/**
 * Insecure DOM Manipulation (Kambhampati et al.): a value put in the page with innerHTML,
 * outerHTML, insertAdjacentHTML or document.write(). A script in that value would run.
 */
export const insecureDomManipulation: Rule<HtmlSink> = {
  id: "insecure-dom-manipulation",
  detect({ ast }) {
    const hits: RuleHit<HtmlSink>[] = [];
    const report = (path: NodePath, kind: HtmlSink["kind"], values: t.Node[], label: string) => {
      const contents = values.map((value) => readContent(value, path));
      const parts = [...new Set(contents.flatMap((content) => content.parts))];
      const hasMarkup = contents.some((content) => content.hasMarkup);
      if (parts.length === 0) return;
      const isHtml = kind === "react" || parts.some((part) => htmlNames.test(nameOf(part)));
      const node = path.node as HtmlSink["node"];
      hits.push({
        message: `${label} puts a value in the page as HTML. If that value contains a script, the browser runs it.`,
        from: node.start!,
        to: node.end!,
        target: { node, kind, hasMarkup, parts, isHtml },
      });
    };

    traverse(ast, {
      AssignmentExpression(path) {
        const { left, right, operator } = path.node;
        if (!t.isMemberExpression(left) || left.computed || !t.isIdentifier(left.property) || (operator !== "=" && operator !== "+=")) return;
        const name = left.property.name;
        if (name !== "innerHTML" && name !== "outerHTML") return;
        if (!path.parentPath.isExpressionStatement() && !path.parentPath.isArrowFunctionExpression()) return;
        if (name === "outerHTML" && operator === "+=") return;
        report(path, name, [right], `\`${name}\``);
      },
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        if (!t.isMemberExpression(callee) || callee.computed || !t.isIdentifier(callee.property)) return;
        const name = callee.property.name;
        if (name === "insertAdjacentHTML" && args.length === 2) report(path, name, [args[1]], "`insertAdjacentHTML`");
        if ((name === "write" || name === "writeln") && memberChain(callee.object)?.at(-1) === "document" && args.every((arg) => t.isExpression(arg))) {
          report(path, "write", args, `\`document.${name}\``);
        }
      },
      // dangerouslySetInnerHTML={{ __html: post.body }}
      ObjectProperty(path) {
        if (keyName(path.node.key) !== "__html") return;
        report(path, "react", [path.node.value], "`dangerouslySetInnerHTML`");
      },
    });
    return hits;
  },
};
