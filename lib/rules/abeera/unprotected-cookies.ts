import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { keyName, memberChain, staticString, unwrap } from "@/lib/detector/ast";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type UnprotectedCookie =
  /** Cookie text: `document.cookie = "a=b"` or a Set-Cookie header. */
  | { kind: "text"; value: t.Expression }
  /** `res.cookie(name, value, options)` and similar calls; `options` is null when there are none. */
  | { kind: "options"; call: t.CallExpression; options: t.ObjectExpression | null }
  /** An object that needs `cookie: { secure: true }` (express-session). */
  | { kind: "session"; options: t.ObjectExpression };

/** All text we can see in an expression, with `\u0000` for the values in between. */
function visibleText(node: t.Node, path: NodePath): string {
  const value = unwrap(node);
  const text = staticString(value);
  if (text !== null) return text;
  if (t.isTemplateLiteral(value)) {
    return value.quasis.map((quasi, index) => quasi.value.raw + (value.expressions[index] ? visibleText(value.expressions[index], path) : "")).join("");
  }
  if (t.isBinaryExpression(value, { operator: "+" })) return visibleText(value.left, path) + visibleText(value.right, path);
  if (t.isIdentifier(value)) {
    const init = path.scope.getBinding(value.name)?.path;
    if (init?.isVariableDeclarator() && init.node.init && !t.isIdentifier(init.node.init)) return visibleText(init.node.init, init);
  }
  return "\u0000";
}

const isDeletion = (text: string) => /max-age\s*=\s*(0|-\d+)\b/i.test(text) || /expires\s*=[^;]*\b19[67]\d\b/i.test(text);

type SecureState = "yes" | "no" | "unknown";
function secureOption(options: t.ObjectExpression): SecureState {
  if (options.properties.some((item) => t.isSpreadElement(item))) return "unknown";
  const option = options.properties.find((item): item is t.ObjectProperty => t.isObjectProperty(item) && keyName(item.key) === "secure");
  if (!option) return "no";
  return t.isBooleanLiteral(option.value, { value: false }) ? "no" : "yes";
}

/** Which argument of a call holds the cookie's options. */
function optionsIndex(path: NodePath<t.CallExpression>): number | null {
  const { callee, arguments: args } = path.node;
  if (!t.isMemberExpression(callee) || callee.computed || !t.isIdentifier(callee.property) || args.length === 0) return null;
  const method = callee.property.name;
  const object = memberChain(callee.object);
  if (method === "cookie" && /^(res|response|reply)$/i.test(object?.at(-1) ?? "") && args.length >= 2) return 2;
  if (method !== "set") return null;

  // js-cookie, and the cookies of a Next.js response.
  if (object && (/^cookies?$/i.test(object.at(-1)!) || object.at(-1) === "cookieStore") && !isMap(callee.object, path)) return args.length === 1 ? 0 : 2;
  const store = unwrap(callee.object);
  const inner = t.isAwaitExpression(store) ? store.argument : store;
  return t.isCallExpression(inner) && memberChain(inner.callee)?.join(".") === "cookies" ? (args.length === 1 ? 0 : 2) : null;
}

function isMap(node: t.Node, path: NodePath) {
  const value = unwrap(node);
  const binding = t.isIdentifier(value) ? path.scope.getBinding(value.name)?.path : null;
  return binding?.isVariableDeclarator() ? t.isNewExpression(binding.node.init) && t.isIdentifier(binding.node.init.callee, { name: "Map" }) : false;
}

/**
 * Unprotected Cookies (Kambhampati et al.): a cookie without the Secure flag also travels over
 * plain HTTP, where others on the network can read it.
 */
export const unprotectedCookies: Rule<UnprotectedCookie> = {
  id: "unprotected-cookies",
  detect({ ast }) {
    const hits: RuleHit<UnprotectedCookie>[] = [];
    const message = "This cookie has no `Secure` flag, so the browser also sends it over plain HTTP, where others can read it.";

    const checkText = (value: t.Node, path: NodePath, from: number, to: number) => {
      if (!t.isExpression(value)) return;
      const text = visibleText(value, path);
      // Nothing visible: the flags may be in the part we can't see.
      if (text.replace(/\u0000/g, "") === "" || /;\s*secure\b/i.test(text) || isDeletion(text) || !text.includes("=")) return;
      hits.push({ message, from, to, target: { kind: "text", value } });
    };

    traverse(ast, {
      AssignmentExpression(path) {
        if (path.node.operator === "=" && memberChain(path.node.left)?.slice(-2).join(".") === "document.cookie") {
          checkText(path.node.right, path, path.node.start!, path.node.end!);
        }
      },
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        const name = t.isMemberExpression(callee) ? keyName(callee.property) : null;
        if (name && /^(setHeader|header|append|set)$/.test(name) && /^set-cookie$/i.test(staticString(args[0]) ?? "") && args[1]) {
          checkText(args[1], path, path.node.start!, path.node.end!);
          return;
        }

        const index = optionsIndex(path);
        if (index !== null) {
          const options = args[index] ? unwrap(args[index]) : null;
          if (options && !t.isObjectExpression(options)) return;
          if (options) {
            const maxAge = options.properties.find((item): item is t.ObjectProperty => t.isObjectProperty(item) && /^maxAge$/i.test(keyName(item.key) ?? ""));
            if (secureOption(options) !== "no" || t.isNumericLiteral(maxAge?.value, { value: 0 })) return;
          }
          hits.push({ message, from: path.node.start!, to: path.node.end!, target: { kind: "options", call: path.node, options } });
          return;
        }

        // express-session: session({ secret, cookie: { … } })
        const [first] = args;
        if (!t.isIdentifier(callee) || !/^(session|expressSession|cookieSession)$/.test(callee.name) || !t.isObjectExpression(first)) return;
        const property = (key: string) => first.properties.find((item): item is t.ObjectProperty => t.isObjectProperty(item) && keyName(item.key) === key);
        if (!property("secret") || first.properties.some((item) => t.isSpreadElement(item))) return;
        const cookie = property("cookie")?.value;
        if (cookie && (!t.isObjectExpression(cookie) || secureOption(cookie) !== "no")) return;
        hits.push({
          message: message.replace("This cookie", "The session cookie"),
          from: path.node.start!,
          to: callee.end!,
          target: t.isObjectExpression(cookie) ? { kind: "options", call: path.node, options: cookie } : { kind: "session", options: first },
        });
      },
    });
    return hits;
  },
};
