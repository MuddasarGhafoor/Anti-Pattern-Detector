import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isHookCall, memberChain, unwrap } from "@/lib/detector/ast";
import { at, codeList, linesOf, setterName, snippet } from "@/lib/detector/guide";
import type { ComponentInfo } from "@/lib/detector/react";
import type { Guide, Rule, RuleContext, RuleHit } from "@/lib/detector/types";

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
  detect(context) {
    const hits: RuleHit[] = [];

    traverse(context.ast, {
      CallExpression(path) {
        const chain = memberChain(path.node.callee);
        if (!chain) return;
        const name = chain.at(-1);

        if (name === "forceUpdate" && chain.length >= 2) {
          hits.push({
            message: "`forceUpdate()` re-renders outside React's normal data flow. Keep the data in state so React re-renders by itself.",
            from: path.node.start!,
            to: path.node.end!,
            guide: classGuide(context, path),
          });
        } else if (name === "reload" && chain.at(-2) === "location") {
          hits.push({
            message: "Reloading the whole page to refresh the UI throws away all state. Update state instead.",
            from: path.node.start!,
            to: path.node.end!,
            guide: reloadGuide(context, path),
          });
        } else if (isHookCall(path.node, "useReducer") && isTickReducer(path.node.arguments[0] as t.Node)) {
          hits.push({
            message: "This `useReducer` only exists to force re-renders. Store the real data in state instead.",
            from: path.node.start!,
            to: path.node.end!,
            guide: hookGuide(context, path, "useReducer"),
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
            guide: hookGuide(context, path, "useState"),
          });
        }
      },
    });
    return hits;
  },
};

// ───────────── Step-by-step guides ─────────────

const arrayMutators = new Set(["push", "pop", "shift", "unshift", "splice", "sort", "reverse", "fill"]);

/** The innermost component around a node. */
function componentAt(components: ComponentInfo[], node: t.Node) {
  return components
    .filter((component) => component.path.node.start! <= node.start! && component.path.node.end! >= node.end!)
    .sort((a, b) => b.path.node.start! - a.path.node.start!)[0];
}

type Mutation = { field: string; node: t.Node; newValue: (field: string) => string };

/** `this.items.push(x)`, `this.count++`, `this.name = x`: changes to instance fields (not state or props). */
function instanceMutation(node: t.Node, code: string): Mutation | null {
  const fieldOf = (target: t.Node) => {
    const chain = memberChain(target);
    return chain && chain[0] === "this" && chain.length >= 2 && chain[1] !== "state" && chain[1] !== "props" ? chain : null;
  };
  if (t.isCallExpression(node)) {
    const chain = fieldOf(node.callee);
    const method = chain?.at(-1);
    if (!chain || chain.length !== 3 || !method || !arrayMutators.has(method)) return null;
    const args = node.arguments.map((argument) => code.slice(argument.start!, argument.end!)).join(", ");
    return {
      field: chain[1],
      node,
      newValue: (field) =>
        method === "push"
          ? `[...state.${field}, ${args}]`
          : method === "unshift"
            ? `[${args}, ...state.${field}]`
            : `/* a new array instead of .${method}() */`,
    };
  }
  if (t.isUpdateExpression(node)) {
    const chain = fieldOf(node.argument);
    if (!chain || chain.length !== 2) return null;
    return { field: chain[1], node, newValue: (field) => `state.${field} ${node.operator === "++" ? "+" : "-"} 1` };
  }
  if (t.isAssignmentExpression(node)) {
    const chain = fieldOf(node.left);
    if (!chain) return null;
    const value = code.slice(node.right.start!, node.right.end!);
    if (chain.length === 2) {
      const operator = node.operator.slice(0, -1);
      return { field: chain[1], node, newValue: (field) => (operator ? `state.${field} ${operator} ${value}` : value) };
    }
    return { field: chain[1], node, newValue: (field) => `{ ...state.${field}, ${chain[2]}: ${value} }` };
  }
  return null;
}

/** forceUpdate() in a class component. */
function classGuide({ code, lines }: RuleContext, call: NodePath<t.CallExpression>): Guide {
  const classPath = call.findParent((parent) => parent.isClass()) as NodePath<t.Class> | null;
  const component = classPath?.node.id?.name ?? "the component";
  const method = call.getFunctionParent();
  const methodName =
    method && (method.isClassMethod() || method.isObjectMethod()) && t.isIdentifier(method.node.key)
      ? method.node.key.name
      : method?.parentPath?.isClassProperty() && t.isIdentifier(method.parentPath.node.key)
        ? method.parentPath.node.key.name
        : null;

  // Instance fields with their starting values: `items = []`, or `this.items = []` in the constructor.
  const initial = new Map<string, { value: string; node: t.Node }>();
  const mutations: Mutation[] = [];
  const reads: t.Node[] = [];
  if (classPath) {
    for (const member of classPath.node.body.body) {
      if (t.isClassProperty(member) && !member.static && t.isIdentifier(member.key) && member.value && !t.isFunction(member.value)) {
        initial.set(member.key.name, { value: code.slice(member.value.start!, member.value.end!), node: member });
      }
    }
    classPath.traverse({
      "CallExpression|UpdateExpression|AssignmentExpression"(path: NodePath) {
        const mutation = instanceMutation(path.node, code);
        if (!mutation) return;
        const inConstructor = path.findParent((parent) => parent.isClassMethod({ kind: "constructor" }));
        if (inConstructor && t.isAssignmentExpression(path.node) && path.node.operator === "=") {
          const value = path.node.right;
          if (!initial.has(mutation.field)) initial.set(mutation.field, { value: code.slice(value.start!, value.end!), node: path.node });
          return;
        }
        mutations.push(mutation);
      },
    });
    const render = classPath.node.body.body.find(
      (member): member is t.ClassMethod => t.isClassMethod(member) && t.isIdentifier(member.key, { name: "render" }),
    );
    if (render) {
      const fields = new Set(mutations.map((mutation) => mutation.field));
      traverse(render, {
        noScope: true,
        MemberExpression(path) {
          const chain = memberChain(path.node);
          if (chain?.length === 2 && chain[0] === "this" && fields.has(chain[1])) reads.push(path.node);
        },
      });
    }
  }

  // Prefer the changes made in the same method as forceUpdate().
  const nearby = mutations.filter(
    (mutation) => method && mutation.node.start! >= method.node.start! && mutation.node.end! <= method.node.end!,
  );
  const changes = nearby.length ? nearby : mutations;
  const fields = [...new Set(changes.map((mutation) => mutation.field))];
  const first = changes[0];
  const field = fields[0] ?? "data";
  const where = linesOf(lines, call.node);

  return {
    id: `force-update:${component}:forceUpdate`,
    steps: [
      {
        title: "Find the data that changes",
        text: fields.length
          ? `${methodName ? `\`${methodName}\`` : "This code"} changes ${codeList(fields.map((name) => `this.${name}`))} and then calls \`forceUpdate()\` (${where}) so the screen catches up. React doesn't watch fields on the instance, so it can't tell they changed.`
          : `\`forceUpdate()\` (${where}) redraws \`${component}\` by hand. Look at what changes just before it: that data belongs in state.`,
        at: at(first?.node ?? call.node),
      },
      {
        title: "Move it into state",
        text: fields.length
          ? `Keep ${codeList(fields)} in \`this.state\` instead of on the instance.`
          : "Keep the data that changes in `this.state`, with its starting value.",
        code: `state = { ${(fields.length ? fields : ["data"]).map((name) => `${name}: ${initial.get(name)?.value ?? "/* starting value */"}`).join(", ")} };`,
        at: at(initial.get(field)?.node),
      },
      {
        title: "Update it with setState",
        text: "Replace the change with `this.setState`. Build a new array or object instead of changing the old one, so React sees the difference.",
        code: first
          ? `this.setState((state) => ({ ${first.field}: ${first.newValue(first.field)} }));`
          : `this.setState({ ${field}: newValue });`,
        at: at(first?.node),
      },
      {
        title: "Read it from state",
        text: reads.length
          ? `Where \`render()\` reads ${codeList([...new Set(reads.map((node) => snippet(code, node)))])} (${linesOf(lines, reads[0])}), read \`this.state.${field}\` instead.`
          : `Read the values from \`this.state\` when rendering, for example \`this.state.${field}\`.`,
        at: at(reads[0]),
      },
      {
        title: "Remove forceUpdate()",
        text: `\`setState\` re-renders \`${component}\` by itself, so delete the \`forceUpdate()\` call on ${where}.`,
        at: at(call.node),
      },
    ],
  };
}

/** `const [, force] = useReducer(x => x + 1, 0)` or `const [, force] = useState()` in a function component. */
function hookGuide({ lines, components }: RuleContext, path: NodePath, hook: "useReducer" | "useState"): Guide {
  const declarator = path.isVariableDeclarator() ? path.node : path.parentPath?.isVariableDeclarator() ? path.parentPath.node : null;
  const dispatch =
    declarator && t.isArrayPattern(declarator.id) && t.isIdentifier(declarator.id.elements[1]) ? declarator.id.elements[1].name : null;
  const component = componentAt(components, path.node);
  const name = component?.name ?? "the component";

  // Calls of the dispatcher, and the change each one follows: `list.push(x); force();`
  const calls: t.Node[] = [];
  const changed: string[] = [];
  let changeNode: t.Node | undefined;
  if (dispatch && component) {
    component.path.traverse({
      CallExpression(call) {
        if (!t.isIdentifier(call.node.callee, { name: dispatch })) return;
        calls.push(call.node);
        const statement = call.parentPath.isExpressionStatement() ? call.parentPath : null;
        const previous = statement?.getAllPrevSiblings().at(-1)?.node;
        const expression = t.isExpressionStatement(previous) ? previous.expression : null;
        const target = t.isCallExpression(expression)
          ? t.isMemberExpression(expression.callee)
            ? expression.callee.object
            : null
          : t.isAssignmentExpression(expression)
            ? expression.left
            : t.isUpdateExpression(expression)
              ? expression.argument
              : null;
        const chain = target ? memberChain(target) : null;
        if (chain && previous) {
          const label = chain.slice(0, chain[1] === "current" ? 2 : 1).join(".");
          if (!changed.includes(label)) changed.push(label);
          changeNode ??= previous;
        }
      },
    });
  }
  const changedName = changed[0]?.replace(/\.current$/, "").replace(/Ref$/, "") || "data";
  const setter = setterName(changedName);
  const callLines = calls.map((call) => call.loc?.start.line).filter((line): line is number => line != null);

  return {
    id: `force-update:${name}:${dispatch ?? hook}`,
    steps: [
      {
        title: "Find the data that changes",
        text: `${dispatch ? `\`${dispatch}\`` : `This \`${hook}\``} (${linesOf(lines, path.node)}) only exists to re-render \`${name}\`${callLines.length ? `; it's called on ${callLines.length === 1 ? "line" : "lines"} ${callLines.join(", ")}` : ""}${changed.length ? `, right after ${codeList(changed)} changes` : ""}. React doesn't know about that change, so the re-render has to be forced.`,
        at: at(changeNode ?? path.node),
      },
      {
        title: "Keep it in state",
        text: `Store ${changed.length ? codeList(changed) : "the changing data"} with \`useState\`, so React knows when it changes.`,
        code: `const [${changedName}, ${setter}] = useState(/* starting value */);`,
      },
      {
        title: "Set a new value instead of changing it",
        text: `Where the code changes ${changed.length ? codeList(changed) : "the data"} and then calls \`${dispatch ?? "the dispatcher"}()\`, call \`${setter}\` with a new value. For a list, copy it: \`${setter}([...${changedName}, item])\`.`,
        at: at(changeNode ?? calls[0]),
      },
      {
        title: "Remove the dummy state",
        text: `Delete the \`${hook}\` on ${linesOf(lines, path.node)}${calls.length ? ` and its ${calls.length === 1 ? "call" : `${calls.length} calls`}` : ""}. Setting real state re-renders by itself.`,
        at: at(path.node),
      },
    ],
  };
}

/** window.location.reload() used to refresh the UI. */
function reloadGuide({ lines, components }: RuleContext, call: NodePath<t.CallExpression>): Guide {
  const component = componentAt(components, call.node)?.name ?? "the component";
  const where = linesOf(lines, call.node);
  return {
    id: `force-update:${component}:reload`,
    steps: [
      {
        title: "Find what the reload refreshes",
        text: `\`location.reload()\` (${where}) reloads the whole page so it shows new data. That also throws away everything on screen: typed text, open menus and the scroll position.`,
        at: at(call.node),
      },
      {
        title: "Keep that data in state",
        text: `Store the data \`${component}\` shows with \`useState\` (or get it from a parent as a prop).`,
        code: "const [items, setItems] = useState(initialItems);",
      },
      {
        title: "Update the state instead",
        text: "After the change (for example after saving), load or build the new data and pass it to the setter. React redraws only what changed.",
        code: 'const response = await fetch("/api/items");\nsetItems(await response.json());',
        at: at(call.node),
      },
      {
        title: "Remove the reload",
        text: `Delete \`location.reload()\` on ${where}.`,
        at: at(call.node),
      },
    ],
  };
}
