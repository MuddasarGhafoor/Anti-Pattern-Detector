import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { calleeName, keyName, memberChain, staticString, unwrap } from "@/lib/detector/ast";
import { envName, isSecretName, looksSecret, secretFormat } from "@/lib/detector/sensitive";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type HardCodedSecret = {
  value: t.StringLiteral | t.TemplateLiteral;
  /** The environment variable to use instead. */
  variable: string;
  /** In `apiKey="…"` the expression needs braces. */
  inJsx: boolean;
};

type Named = { name: string; prefix: string };

/** The part of a container's name that says what it's for: `dbConfig` → "db". */
function prefixOf(path: NodePath): string {
  const holder = path.findParent((parent) => parent.isVariableDeclarator() || parent.isObjectProperty() || parent.isStatement());
  const name = holder?.isVariableDeclarator() && t.isIdentifier(holder.node.id) ? holder.node.id.name : holder?.isObjectProperty() ? keyName(holder.node.key) : null;
  if (!name || holder?.isStatement()) return "";
  const short = name.replace(/_?(config|configuration|options|opts|settings|params|credentials|connection|data|info|object|obj)$/i, "");
  return /^(module|exports|default|user|users|body|payload|data|state|initial\w*|form\w*)?$/i.test(short) ? "" : short;
}

/** The name a string is given to: a variable, key, attribute, default value or comparison. */
function nameFor(path: NodePath): Named | null {
  const { parentPath, key } = path;
  if (!parentPath) return null;
  const { node } = parentPath;
  if (parentPath.isTSAsExpression() || parentPath.isTSSatisfiesExpression()) return nameFor(parentPath);
  if (t.isVariableDeclarator(node) && key === "init" && t.isIdentifier(node.id)) return { name: node.id.name, prefix: "" };
  if (t.isAssignmentPattern(node) && key === "right" && t.isIdentifier(node.left)) return { name: node.left.name, prefix: "" };
  if (t.isObjectProperty(node) && key === "value" && !node.computed) {
    const name = keyName(node.key);
    return name ? { name, prefix: prefixOf(parentPath.parentPath!) } : null;
  }
  if (t.isClassProperty(node) && key === "value" && t.isIdentifier(node.key)) return { name: node.key.name, prefix: "" };
  if (t.isAssignmentExpression(node, { operator: "=" }) && key === "right") {
    const name = memberChain(node.left)?.at(-1);
    return name ? { name, prefix: "" } : null;
  }
  // if (password === "admin123")
  if (t.isBinaryExpression(node) && /^[!=]==?$/.test(node.operator)) {
    const name = memberChain(key === "left" ? node.right : node.left)?.at(-1);
    return name ? { name, prefix: "" } : null;
  }
  if (t.isLogicalExpression(node) && key === "right") return nameFor(parentPath);
  if (t.isJSXAttribute(node) && t.isJSXIdentifier(node.name)) return { name: node.name.name, prefix: "" };
  if (t.isJSXExpressionContainer(node)) return nameFor(parentPath);
  // jwt.sign(payload, "secret")
  if (t.isCallExpression(node) && path.listKey === "arguments" && key === 1 && t.isMemberExpression(node.callee)) {
    const method = calleeName(node.callee);
    if ((method === "sign" || method === "verify") && /^(jwt|jsonwebtoken)$/i.test(memberChain(node.callee.object)?.at(-1) ?? "")) {
      return { name: "secret", prefix: "jwt" };
    }
  }
  return null;
}

/**
 * Hard-coded Sensitive Information (Kambhampati et al.): a password, key or token written in the
 * code. Everyone who can see the code (or its history) can use it.
 */
export const hardCodedSensitiveInformation: Rule<HardCodedSecret> = {
  id: "hard-coded-sensitive-information",
  detect({ ast, code }) {
    const hits: RuleHit<HardCodedSecret>[] = [];
    const taken = new Map<string, string>();
    /** A variable name for this value; a second secret with the same name gets a number. */
    const variableFor = (name: string, value: string) => {
      for (let count = 1; ; count++) {
        const candidate = count === 1 ? name : `${name}_${count}`;
        const isFree = !taken.has(candidate) && !new RegExp(`\\benv\\.(VITE_)?${candidate}\\b`).test(code);
        if (taken.get(candidate) !== value && !isFree) continue;
        taken.set(candidate, value);
        return candidate;
      }
    };

    traverse(ast, {
      "StringLiteral|TemplateLiteral"(path: NodePath) {
        const node = path.node as t.StringLiteral | t.TemplateLiteral;
        const value = staticString(node);
        if (value === null || (path.parentPath?.isObjectProperty() && path.key === "key")) return;
        const named = nameFor(path);
        const format = secretFormat(value);
        const byName = named !== null && isSecretName(named.name) && (named.prefix === "jwt" || looksSecret(named.name, value));
        if (!format && !byName) return;
        // Imports and object keys are names, not values.
        if (path.parentPath?.isImportDeclaration() || path.parentPath?.isTSLiteralType() || unwrap(node) !== node) return;

        const name = byName && !format?.endsWith("_URL") ? envName(named.prefix, named.name) : format!;
        const variable = variableFor(name, value);
        const what = format?.endsWith("_URL") ? "This address has a user name and password in it" : named ? `\`${named.name}\` is written in the code` : "This key is written in the code";
        hits.push({
          message: `${what}, so everyone who can read the code has it. Keep it in an environment variable.`,
          from: node.start!,
          to: node.end!,
          target: { value: node, variable, inJsx: path.parentPath?.isJSXAttribute() ?? false },
        });
      },
    });
    return hits;
  },
};
