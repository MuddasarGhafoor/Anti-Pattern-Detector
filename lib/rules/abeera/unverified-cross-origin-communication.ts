import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isGlobal, keyName, memberChain, mentions, resolveConst, staticString, unwrap } from "@/lib/detector/ast";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type CrossOriginMessage =
  | {
      kind: "send";
      /** The `"*"` that lets any site read the message. */
      wildcard: t.Expression;
      /** The site the message is for, as code. */
      origin: string;
      isKnown: boolean;
    }
  | { kind: "receive"; handler: t.ArrowFunctionExpression | t.FunctionExpression | t.FunctionDeclaration };

/** The origin of the window a message goes to, when the code says which one that is. */
function originOf(receiver: t.Node, path: NodePath): string | null {
  const chain = memberChain(receiver);
  // Answering a message: event.source.postMessage(…) goes to event.origin.
  if (chain?.length === 2 && chain[1] === "source") return `${chain[0]}.origin`;
  const opened = resolveConst(path, receiver);
  if (!t.isCallExpression(opened) || memberChain(opened.callee)?.at(-1) !== "open") return null;
  const address = staticString(opened.arguments[0]);
  try {
    const url = new URL(address ?? "");
    return /^https?:$/.test(url.protocol) ? JSON.stringify(url.origin) : null;
  } catch {
    return null;
  }
}

const mentionsOrigin = (node: t.Node) => mentions(node, new Set(["origin", "source", "isTrusted"]));

/**
 * Unverified Cross-Origin Communication (Kambhampati et al.): a message sent to any origin with
 * "*", or a message listener that never checks who sent the message.
 */
export const unverifiedCrossOriginCommunication: Rule<CrossOriginMessage> = {
  id: "unverified-cross-origin-communication",
  detect({ ast, code }) {
    const hits: RuleHit<CrossOriginMessage>[] = [];

    function checkHandler(value: t.Node, path: NodePath, from: number, to: number) {
      let handler = unwrap(value);
      if (t.isIdentifier(handler)) {
        const binding = path.scope.getBinding(handler.name);
        if (!binding?.constant) return;
        // Used for something else too: then not every caller passes a message event.
        const isListener = binding.referencePaths.every((reference) => {
          const parent = reference.parent;
          return (
            (t.isCallExpression(parent) && /^(add|remove)EventListener$/.test(memberChain(parent.callee)?.at(-1) ?? "") && staticString(parent.arguments[0]) === "message") ||
            (t.isAssignmentExpression(parent) && memberChain(parent.left)?.at(-1) === "onmessage")
          );
        });
        if (!isListener) return;
        const declared = binding.path.isVariableDeclarator() ? binding.path.node.init : binding.path.node;
        if (!declared) return;
        handler = unwrap(declared);
      }
      if (!t.isArrowFunctionExpression(handler) && !t.isFunctionExpression(handler) && !t.isFunctionDeclaration(handler)) return;
      const [event] = handler.params;
      if (!t.isIdentifier(event) && !(t.isObjectPattern(event) && !event.properties.some((item) => t.isRestElement(item)))) return;
      if (mentionsOrigin(handler)) return;
      hits.push({
        message: "This listener accepts messages from every site. Check `event.origin` before using the message.",
        from,
        to,
        target: { kind: "receive", handler },
      });
    }

    traverse(ast, {
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        const chain = memberChain(callee);
        const name = chain?.at(-1) ?? (t.isMemberExpression(callee) ? keyName(callee.property) : null);

        if (name === "postMessage" && t.isMemberExpression(callee) && args.length >= 2) {
          const second = unwrap(args[1]);
          const option = t.isObjectExpression(second)
            ? second.properties.find((item): item is t.ObjectProperty => t.isObjectProperty(item) && keyName(item.key) === "targetOrigin")?.value
            : second;
          if (!option || !t.isExpression(option) || staticString(option) !== "*") return;
          const origin = originOf(callee.object, path);
          hits.push({
            message: '`postMessage(…, "*")` sends the message to whatever site is open in that window. Name the site it\'s for.',
            from: option.start!,
            to: option.end!,
            target: { kind: "send", wildcard: option, origin: origin ?? "window.location.origin", isKnown: origin !== null },
          });
        }

        // A bare addEventListener is the window's, except in a worker (which has no window or document).
        const onWindow = chain?.length === 2 ? chain[0] === "window" : chain?.length === 1 && isGlobal(path, chain[0]) && /\b(window|document)\b/.test(code);
        if (name === "addEventListener" && onWindow && args.length >= 2 && staticString(args[0]) === "message") {
          checkHandler(args[1], path, path.node.start!, args[0].end!);
        }
      },
      AssignmentExpression(path) {
        const chain = memberChain(path.node.left);
        if (chain?.length === 2 && chain[0] === "window" && chain[1] === "onmessage") {
          checkHandler(path.node.right, path, path.node.start!, path.node.left.end!);
        }
      },
    });
    return hits;
  },
};
