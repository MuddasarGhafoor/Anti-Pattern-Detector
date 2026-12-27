import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { keyName, memberChain, unwrap } from "@/lib/detector/ast";
import { isPrivateName } from "@/lib/detector/sensitive";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type LoggedSecret = {
  /** The text to replace, and what it's in: `${…}` in a template, a `{ password }` shorthand or anything else. */
  from: number;
  to: number;
  place: "value" | "template" | "shorthand";
  name: string;
};

const methods = /^(log|info|debug|warn|error|trace|table|dir|fatal|verbose)$/;
const loggers = /^(console|logger|log|winston|pino)$/i;

/** The secret a name or member expression reads: `user.password` → "password". */
function secretIn(node: t.Node): string | null {
  const value = unwrap(node);
  const member = t.isMemberExpression(value) || t.isOptionalMemberExpression(value);
  const name = memberChain(value)?.at(-1) ?? (member ? keyName(value.property) : null);
  return name && isPrivateName(name) ? name : null;
}

/** Collects the secrets that end up in the log text of an argument. */
function collect(node: t.Node, found: LoggedSecret[]) {
  const value = unwrap(node);
  const name = secretIn(value);
  if (name) {
    found.push({ from: node.start!, to: node.end!, place: "value", name });
  } else if (t.isTemplateLiteral(value)) {
    value.expressions.forEach((expression, index) => {
      const inside = secretIn(expression);
      if (inside) found.push({ from: value.quasis[index].end!, to: value.quasis[index + 1].start!, place: "template", name: inside });
      else collect(expression, found);
    });
  } else if (t.isBinaryExpression(value, { operator: "+" })) {
    collect(value.left, found);
    collect(value.right, found);
  } else if (t.isLogicalExpression(value)) {
    collect(value.left, found);
    collect(value.right, found);
  } else if (t.isConditionalExpression(value)) {
    collect(value.consequent, found);
    collect(value.alternate, found);
  } else if (t.isArrayExpression(value)) {
    for (const element of value.elements) if (element) collect(element, found);
  } else if (t.isObjectExpression(value)) {
    for (const property of value.properties) {
      if (!t.isObjectProperty(property)) continue;
      const key = property.computed ? null : keyName(property.key);
      if (property.shorthand && key && isPrivateName(key)) {
        found.push({ from: property.start!, to: property.end!, place: "shorthand", name: key });
      } else if (key && isPrivateName(key) && !t.isStringLiteral(property.value) && !t.isBooleanLiteral(property.value) && !t.isUnaryExpression(property.value)) {
        found.push({ from: property.value.start!, to: property.value.end!, place: "value", name: key });
      } else collect(property.value, found);
    }
  } else if (t.isCallExpression(value)) {
    // JSON.stringify(token) or token.toString() still show it; hash(password) doesn't.
    const callee = memberChain(value.callee)?.join(".") ?? "";
    const [argument] = value.arguments;
    if ((callee === "JSON.stringify" || callee === "String") && argument) {
      const inside = secretIn(argument);
      if (inside) found.push({ from: value.start!, to: value.end!, place: "value", name: inside });
      else collect(argument, found);
    } else if (t.isMemberExpression(value.callee) && keyName(value.callee.property) === "toString") {
      const inside = secretIn(value.callee.object);
      if (inside) found.push({ from: value.start!, to: value.end!, place: "value", name: inside });
    }
  }
}

/**
 * Logging Sensitive Information (Kambhampati et al.): a password, key or token written to the
 * log. Logs are kept, copied and read by more people than the value was meant for.
 */
export const loggingSensitiveInformation: Rule<LoggedSecret> = {
  id: "logging-sensitive-information",
  detect({ ast }) {
    const hits: RuleHit<LoggedSecret>[] = [];
    traverse(ast, {
      CallExpression({ node }) {
        const { callee } = node;
        if (!t.isMemberExpression(callee) || !methods.test(keyName(callee.property) ?? "")) return;
        if (!loggers.test(memberChain(callee.object)?.at(-1) ?? "")) return;
        const found: LoggedSecret[] = [];
        for (const argument of node.arguments) collect(argument, found);
        for (const target of found) {
          hits.push({
            message: `\`${target.name}\` is written to the log, where everyone who can open the log can read it.`,
            from: target.from,
            to: target.to,
            target,
          });
        }
      },
    });
    return hits;
  },
};
