import * as t from "@babel/types";
import { memberChain, unwrap } from "@/lib/detector/ast";
import { indentAt, indentUnit, source } from "@/lib/detector/edits";
import { quoteFor } from "@/lib/detector/imports";
import type { Fixer } from "@/lib/detector/types";
import type { JsonByHand, JsonPart } from "@/lib/rules/daniyal/json-injection";

/** A string as code, in the file's own quotes. */
function quoted(text: string, quote: string) {
  const json = JSON.stringify(text);
  return quote === '"' ? json : `'${json.slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
}

/** Text inside a template literal, with line breaks and backslashes escaped. */
const templateText = (text: string) => JSON.stringify(text).slice(1, -1).replace(/\\"/g, '"').replace(/`|\$\{/g, "\\$&");

/** Writes a JSON value as code: `{ name: user.name, age: 3 }`. */
function print(code: string, part: JsonPart, indent: string | null, quote: string): string {
  const inner = indent === null ? null : indent + indentUnit(code);
  const wrap = (open: string, items: string[], close: string) => {
    if (items.length === 0) return open + close;
    const space = open === "{" ? " " : "";
    return inner === null ? `${open}${space}${items.join(", ")}${space}${close}` : `${open}\n${items.map((item) => `${inner}${item},`).join("\n")}\n${indent}${close}`;
  };
  switch (part.kind) {
    case "literal":
      return typeof part.value === "string" ? quoted(part.value, quote) : String(part.value);
    case "code": {
      // `${JSON.stringify(items)}` in the text is just `items` here.
      const value = unwrap(part.node);
      const isEncoded = t.isCallExpression(value) && value.arguments.length === 1 && memberChain(value.callee)?.join(".") === "JSON.stringify";
      return source(code, isEncoded ? value.arguments[0] : part.node);
    }
    case "text":
      return `\`${part.parts.map((piece) => (typeof piece === "string" ? templateText(piece) : `\${${source(code, piece)}}`)).join("")}\``;
    case "array":
      return wrap("[", part.items.map((item) => print(code, item, inner, quote)), "]");
    case "object":
      return wrap(
        "{",
        part.entries.map(({ key, value }) => {
          const text = print(code, value, inner, quote);
          if (key.kind !== "literal") return `[${print(code, key, null, quote)}]: ${text}`;
          const name = String(key.value);
          if (name === text) return name;
          return `${/^[A-Za-z_$][\w$]*$/.test(name) ? name : quoted(name, quote)}: ${text}`;
        }),
        "}",
      );
  }
}

/** Reads JSON with JSON.parse(), and writes it with JSON.stringify(). */
export const fixJsonInjection: Fixer<JsonByHand> = (target, { code }) => {
  if (target.kind === "eval") {
    return {
      label: "Use JSON.parse",
      edits: [{ from: target.call.start!, to: target.call.end!, insert: `JSON.parse(${source(code, target.json)})` }],
      caution: "JSON.parse only accepts strict JSON: keys in double quotes and no trailing commas.",
    };
  }
  const { node, value } = target;
  const isParse = t.isCallExpression(node);
  const quote = quoteFor(code);
  const short = print(code, value, null, quote);
  const text = short.length <= 70 ? short : print(code, value, indentAt(code, node.start!), quote);
  return {
    label: isParse ? "Use the object itself" : "Use JSON.stringify",
    edits: [{ from: node.start!, to: node.end!, insert: isParse ? text : `JSON.stringify(${text})` }],
    caution: target.quoted ? "Values that were in quotes keep their own type now: a number stays a number." : undefined,
  };
};
