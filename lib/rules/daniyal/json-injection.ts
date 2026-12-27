import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isGlobal, memberChain, resolveConst, staticString, unwrap } from "@/lib/detector/ast";
import type { Rule, RuleHit } from "@/lib/detector/types";

/** A JSON value with code in it. */
export type JsonPart =
  | { kind: "literal"; value: string | number | boolean | null }
  | { kind: "code"; node: t.Expression }
  /** Text around values: `Hi ${name}!` */
  | { kind: "text"; parts: (string | t.Expression)[] }
  | { kind: "array"; items: JsonPart[] }
  | { kind: "object"; entries: { key: JsonPart; value: JsonPart }[] };

export type JsonByHand =
  | { kind: "eval"; call: t.CallExpression; json: t.Expression }
  | { kind: "build"; node: t.Expression; value: JsonPart; quoted: boolean };

/** Flattens `"a" + b + `c${d}`` into its strings and values. */
function flatten(node: t.Expression): (string | t.Expression)[] {
  const value = unwrap(node) as t.Expression;
  const text = staticString(value);
  if (text !== null) return [text];
  if (t.isTemplateLiteral(value)) {
    return value.quasis.flatMap((quasi, index) => [quasi.value.cooked ?? "", ...(value.expressions[index] ? [value.expressions[index] as t.Expression] : [])]);
  }
  if (t.isBinaryExpression(value, { operator: "+" }) && t.isExpression(value.left)) return [...flatten(value.left), ...flatten(value.right)];
  return [value];
}

const inText = "\u0001";
const asValue = "\u0002";

/** Reads JSON text with values in it. Null when it isn't complete, valid JSON. */
function readJson(parts: (string | t.Expression)[]): { value: JsonPart; quoted: boolean } | null {
  const nodes = parts.filter((part): part is t.Expression => typeof part !== "string");
  if (nodes.length === 0) return null;
  let text = "";
  let inString = false;
  let quoted = false;
  let index = 0;
  for (const part of parts) {
    if (typeof part !== "string") {
      text += inString ? `${inText}${index++}${inText}` : `"${asValue}${index++}${asValue}"`;
      quoted ||= inString;
      continue;
    }
    for (let at = 0; at < part.length; at++) {
      if (part[at] === "\\" && inString) at++;
      else if (part[at] === '"') inString = !inString;
    }
    text += part;
  }
  // Control characters in a JSON string aren't allowed: stand in for them while parsing.
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replaceAll(inText, "\ue001").replaceAll(asValue, "\ue002"));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;

  const convert = (value: unknown): JsonPart => {
    if (Array.isArray(value)) return { kind: "array", items: value.map(convert) };
    if (typeof value === "object" && value !== null) {
      return { kind: "object", entries: Object.entries(value).map(([key, item]) => ({ key: convert(key), value: convert(item) })) };
    }
    if (typeof value !== "string") return { kind: "literal", value: value as number | boolean | null };
    const whole = /^[\ue001\ue002](\d+)[\ue001\ue002]$/.exec(value);
    if (whole) return { kind: "code", node: nodes[Number(whole[1])] };
    if (!value.includes("\ue001")) return { kind: "literal", value };
    return { kind: "text", parts: value.split(/\ue001(\d+)\ue001/).map((piece, place) => (place % 2 ? nodes[Number(piece)] : piece)) };
  };
  return { value: convert(parsed), quoted };
}

/** The JSON in `eval("(" + json + ")")` or `new Function("return " + json)()`. */
function evaluatedJson(argument: t.Node | undefined, wrapper: RegExp): t.Expression | null {
  if (!t.isExpression(argument)) return null;
  const parts = flatten(argument).filter((part) => part !== "");
  const values = parts.filter((part): part is t.Expression => typeof part !== "string");
  if (values.length !== 1) return null;
  const around = parts.map((part) => (typeof part === "string" ? part : "@")).join("");
  return wrapper.test(around) ? values[0] : null;
}

const jsonNames = /json|response|payload|body|data|text|result|content/i;

/**
 * JSON Injection (Kambhampati et al.): JSON read with eval(), or JSON text put together by hand.
 * A quote or a bit of code in a value can then change the data, or run.
 */
export const jsonInjection: Rule<JsonByHand> = {
  id: "json-injection",
  detect({ ast }) {
    const hits: RuleHit<JsonByHand>[] = [];

    const inspect = (path: NodePath<t.BinaryExpression> | NodePath<t.TemplateLiteral>) => {
      const { node, parentPath } = path;
      if (parentPath?.isBinaryExpression({ operator: "+" }) || parentPath?.isTaggedTemplateExpression()) return;
      if (parentPath?.isTemplateLiteral() || (parentPath as NodePath | null)?.node.type.startsWith("TS") && !parentPath?.isTSAsExpression()) return;
      const parts = flatten(node);
      if (!/^\s*[{[]/.test(typeof parts[0] === "string" ? parts[0] || String(parts[1]) : "")) return;
      const read = readJson(parts);
      // At least one key: `[${a}, ${b}]` is as likely text for people.
      if (!read || !hasKey(read.value)) return;
      // A value that is JSON text already would be encoded twice.
      const encoded = parts.some((part) => typeof part !== "string" && t.isIdentifier(part) && isStringify(resolveConst(path, part)));
      if (encoded) return;
      const parsed = parentPath?.isCallExpression() && memberChain(parentPath.node.callee)?.join(".") === "JSON.parse" ? parentPath.node : null;
      hits.push({
        message: "This JSON is put together by hand, so a quote in one of the values can add or change data. `JSON.stringify` escapes them.",
        from: node.start!,
        to: node.end!,
        target: { kind: "build", node: parsed ?? node, ...read },
      });
    };

    traverse(ast, {
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        let json: t.Expression | null = null;
        if (t.isIdentifier(callee, { name: "eval" }) && isGlobal(path, "eval") && args.length === 1) {
          json = evaluatedJson(args[0], /^\(\s*@\s*\)$/);
          const chain = memberChain(args[0]);
          if (!json && chain && t.isExpression(args[0]) && jsonNames.test(chain.at(-1)!)) json = args[0];
        } else if ((t.isNewExpression(callee) || t.isCallExpression(callee)) && t.isIdentifier(callee.callee, { name: "Function" }) && args.length === 0) {
          json = callee.arguments.length === 1 ? evaluatedJson(callee.arguments[0], /^\s*(["']use strict["'];\s*)?return\s*(@|\(\s*@\s*\))\s*;?\s*$/) : null;
        }
        if (!json) return;
        hits.push({
          message: "This reads JSON by running it as code, so any code in the data runs too. `JSON.parse` only reads data.",
          from: path.node.start!,
          to: path.node.end!,
          target: { kind: "eval", call: path.node, json },
        });
      },
      BinaryExpression(path) {
        if (path.node.operator === "+") inspect(path);
      },
      TemplateLiteral: inspect,
    });
    return hits;
  },
};

function isStringify(node: t.Node) {
  return t.isCallExpression(node) && memberChain(node.callee)?.join(".") === "JSON.stringify";
}

function hasKey(value: JsonPart): boolean {
  return value.kind === "object" ? value.entries.length > 0 : value.kind === "array" && value.items.some(hasKey);
}
