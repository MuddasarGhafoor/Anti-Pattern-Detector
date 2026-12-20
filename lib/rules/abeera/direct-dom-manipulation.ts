import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain } from "@/lib/detector/ast";
import type { Rule, RuleHit } from "@/lib/detector/types";

const documentMethods = new Set([
  "getElementById",
  "getElementsByClassName",
  "getElementsByTagName",
  "getElementsByName",
  "querySelector",
  "querySelectorAll",
  "createElement",
  "createTextNode",
  "write",
  "writeln",
  "execCommand",
]);
const elementMethods = new Set([
  "appendChild",
  "removeChild",
  "replaceChild",
  "insertBefore",
  "insertAdjacentHTML",
  "insertAdjacentElement",
  "insertAdjacentText",
  "setAttribute",
  "removeAttribute",
  "replaceWith",
  "replaceChildren",
]);
const classListMethods = new Set(["add", "remove", "toggle", "replace"]);
const writableProperties = new Set(["innerHTML", "outerHTML", "innerText", "textContent", "className", "style"]);

/** Whether an expression came from the DOM: a document query, or a ref's `.current`. */
function isDomTarget(node: t.Node): boolean {
  if (t.isCallExpression(node)) {
    const chain = memberChain(node.callee);
    return !!chain && chain[0] === "document";
  }
  const chain = memberChain(node);
  return !!chain && (chain.includes("current") || chain[0] === "document");
}

/**
 * Direct DOM Manipulation: changing the page with document.getElementById(), innerHTML,
 * element.style and friends inside React. React no longer knows what's on screen, so the next
 * render can undo or clash with it (ReactSniffer).
 */
export const directDomManipulation: Rule = {
  id: "direct-dom-manipulation",
  reactOnly: true,
  detect({ ast }) {
    const hits: RuleHit[] = [];
    const reported = new Set<number>();
    const report = (node: t.Node, message: string) => {
      if (reported.has(node.start!)) return;
      reported.add(node.start!);
      hits.push({ message, from: node.start!, to: node.end! });
    };

    traverse(ast, {
      CallExpression(path) {
        const callee = path.node.callee;
        const chain = memberChain(callee);
        const name = chain?.at(-1) ?? (t.isMemberExpression(callee) && t.isIdentifier(callee.property) ? callee.property.name : null);
        if (!name) return;

        if (chain && chain.length === 2 && chain[0] === "document" && documentMethods.has(name)) {
          report(path.node, `\`document.${name}()\` reaches into the DOM behind React's back. Use state, props or a ref instead.`);
        } else if (name === "findDOMNode") {
          report(path.node, "`findDOMNode()` is deprecated direct DOM access. Use a ref instead.");
        } else if (t.isMemberExpression(callee) && elementMethods.has(name)) {
          report(path.node, `\`.${name}()\` changes the DOM directly. Render the change from state instead.`);
        } else if (t.isMemberExpression(callee) && classListMethods.has(name)) {
          const object = callee.object;
          if (t.isMemberExpression(object) && t.isIdentifier(object.property, { name: "classList" })) {
            report(path.node, `\`classList.${name}()\` edits classes directly. Compute \`className\` from state instead.`);
          }
        }
      },
      AssignmentExpression(path) {
        const left = path.node.left;
        if (!t.isMemberExpression(left) || left.computed || !t.isIdentifier(left.property)) return;
        const property = left.property.name;
        // element.style.color = "red"
        const styleTarget =
          t.isMemberExpression(left.object) && t.isIdentifier(left.object.property, { name: "style" }) ? left.object.object : null;
        if (styleTarget) {
          report(path.node, "Setting `style` directly changes the DOM. Pass a `style` prop or class from state instead.");
        } else if (writableProperties.has(property)) {
          report(path.node, `Assigning \`.${property}\` changes the DOM directly. Render it from state instead.`);
        } else if ((property === "value" || property === "checked") && isDomTarget(left.object)) {
          report(path.node, `Setting \`.${property}\` on a DOM node bypasses React. Keep the value in state instead.`);
        }
      },
    });
    return hits;
  },
};
