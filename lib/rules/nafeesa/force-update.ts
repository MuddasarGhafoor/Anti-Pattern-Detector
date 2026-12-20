import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { isHookCall, memberChain, unwrap } from "@/lib/detector/ast";
import type { Rule, RuleHit } from "@/lib/detector/types";

/** `x => x + 1`, `c => !c`, `() => ({})`: reducers that only exist to change something. */
function isTickReducer(node: t.Node | undefined) {
  if (!t.isArrowFunctionExpression(node) && !t.isFunctionExpression(node)) return false;
  if (node.params.length > 1) return false;
  let body: t.Node = node.body;
  if (t.isBlockStatement(body)) {
    if (body.body.length !== 1 || !t.isReturnStatement(body.body[0])) return false;
    body = body.body[0].argument ?? body;
  }
  const value = unwrap(body);
  const param = node.params[0];
  const isParam = (expression: t.Node) => t.isIdentifier(param) && t.isIdentifier(unwrap(expression), { name: param.name });
  if (t.isBinaryExpression(value, { operator: "+" }) && isParam(value.left) && t.isNumericLiteral(value.right)) return true;
  if (t.isUnaryExpression(value, { operator: "!" }) && isParam(value.argument)) return true;
  if (t.isObjectExpression(value) && value.properties.length === 0) return true;
  return false;
}

/**
 * Force Update: forcing a re-render (forceUpdate(), a dummy reducer, a page reload) instead of
 * letting state or props changes drive the UI (ReactSniffer).
 */
export const forceUpdate: Rule = {
  id: "force-update",
  reactOnly: true,
  detect({ ast }) {
    const hits: RuleHit[] = [];

    traverse(ast, {
      CallExpression(path) {
        const chain = memberChain(path.node.callee);
        if (!chain) return;
        const name = chain.at(-1);

        if (name === "forceUpdate" && chain.length >= 2) {
          hits.push({
            message: "`forceUpdate()` re-renders outside React's normal data flow. Keep the data in state so React re-renders by itself.",
            from: path.node.start!,
            to: path.node.end!,
          });
        } else if (name === "reload" && chain.at(-2) === "location") {
          hits.push({
            message: "Reloading the whole page to refresh the UI throws away all state. Update state instead.",
            from: path.node.start!,
            to: path.node.end!,
          });
        } else if (isHookCall(path.node, "useReducer") && isTickReducer(path.node.arguments[0] as t.Node)) {
          hits.push({
            message: "This `useReducer` only exists to force re-renders. Store the real data in state instead.",
            from: path.node.start!,
            to: path.node.end!,
          });
        }
      },
      VariableDeclarator(path) {
        const { id, init } = path.node;
        // const [, forceRender] = useState(): the value is ignored, only the setter is used.
        if (t.isArrayPattern(id) && id.elements[0] === null && t.isIdentifier(id.elements[1]) && isHookCall(init, "useState")) {
          hits.push({
            message: `The state value is thrown away; \`${id.elements[1].name}\` is only used to force re-renders.`,
            from: path.node.start!,
            to: path.node.end!,
          });
        }
      },
    });
    return hits;
  },
};
