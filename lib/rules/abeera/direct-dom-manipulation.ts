import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isHookCall, memberChain, unwrap } from "@/lib/detector/ast";
import { at, camelName, linesOf, pascalName, setterName, snippet } from "@/lib/detector/guide";
import type { Guide, GuideStep, Rule, RuleContext, RuleHit } from "@/lib/detector/types";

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
  detect(context) {
    const hits: RuleHit[] = [];
    const reported = new Set<number>();
    const report = (path: NodePath, message: string, change: DomChange) => {
      const node = path.node;
      if (reported.has(node.start!)) return;
      reported.add(node.start!);
      hits.push({ message, from: node.start!, to: node.end!, guide: domGuide(context, path, change) });
    };

    traverse(context.ast, {
      CallExpression(path) {
        const callee = path.node.callee;
        const chain = memberChain(callee);
        const name = chain?.at(-1) ?? (t.isMemberExpression(callee) && t.isIdentifier(callee.property) ? callee.property.name : null);
        if (!name) return;

        if (chain && chain.length === 2 && chain[0] === "document" && documentMethods.has(name)) {
          report(path, `\`document.${name}()\` reaches into the DOM behind React's back. Use state, props or a ref instead.`, {
            kind: name.startsWith("create") ? "create" : name.startsWith("write") || name === "execCommand" ? "write" : "query",
            method: name,
          });
        } else if (name === "findDOMNode") {
          report(path, "`findDOMNode()` is deprecated direct DOM access. Use a ref instead.", { kind: "findDOMNode", method: name });
        } else if (t.isMemberExpression(callee) && elementMethods.has(name)) {
          report(path, `\`.${name}()\` changes the DOM directly. Render the change from state instead.`, {
            kind: "insert",
            method: name,
            target: callee.object,
          });
        } else if (t.isMemberExpression(callee) && classListMethods.has(name)) {
          const object = callee.object;
          if (t.isMemberExpression(object) && t.isIdentifier(object.property, { name: "classList" })) {
            const first = path.node.arguments[0];
            report(path, `\`classList.${name}()\` edits classes directly. Compute \`className\` from state instead.`, {
              kind: "classList",
              method: name,
              target: object.object,
              className: t.isStringLiteral(first) ? first.value : null,
            });
          }
        }
      },
      AssignmentExpression(path) {
        const left = path.node.left;
        if (!t.isMemberExpression(left) || left.computed || !t.isIdentifier(left.property)) return;
        const property = left.property.name;
        const value = path.node.right;
        // element.style.color = "red"
        const styleTarget =
          t.isMemberExpression(left.object) && t.isIdentifier(left.object.property, { name: "style" }) ? left.object.object : null;
        if (styleTarget) {
          report(path, "Setting `style` directly changes the DOM. Pass a `style` prop or class from state instead.", {
            kind: "style",
            property,
            target: styleTarget,
            value,
          });
        } else if (writableProperties.has(property)) {
          report(path, `Assigning \`.${property}\` changes the DOM directly. Render it from state instead.`, {
            kind: property === "className" ? "className" : property === "style" ? "style" : "content",
            property,
            target: left.object,
            value,
          });
        } else if ((property === "value" || property === "checked") && isDomTarget(left.object)) {
          report(path, `Setting \`.${property}\` on a DOM node bypasses React. Keep the value in state instead.`, {
            kind: "value",
            property,
            target: left.object,
            value,
          });
        }
      },
    });
    return hits;
  },
};

// ───────────── Step-by-step guide ─────────────

type DomChange =
  | { kind: "content" | "style" | "className" | "value"; property: string; target: t.Node; value: t.Node }
  | { kind: "classList"; method: string; target: t.Node; className: string | null }
  | { kind: "insert"; method: string; target: t.Node }
  | { kind: "query" | "create" | "write" | "findDOMNode"; method: string };

/** What an expression points at: `#greeting`, `.menu`, a ref, or a variable. */
type Target = { label: string; key: string; id?: string; className?: string; ref?: string; name: string };

function describeTarget(path: NodePath, node: t.Node | undefined, depth = 0): Target | null {
  if (!node) return null;
  const value = unwrap(node);
  if (t.isCallExpression(value)) {
    const chain = memberChain(value.callee);
    const argument = value.arguments[0];
    if (chain?.[0] === "document" && t.isStringLiteral(argument)) {
      const query = argument.value.trim();
      if (chain[1] === "getElementById" || /^#[\w-]+$/.test(query)) {
        const id = query.replace(/^#/, "");
        return { label: `\`#${id}\``, key: `#${id}`, id, name: camelName(id) };
      }
      if (/^\.[\w-]+$/.test(query) || chain[1] === "getElementsByClassName") {
        const className = query.replace(/^\./, "");
        return { label: `\`.${className}\``, key: `.${className}`, className, name: camelName(className) };
      }
      return { label: `\`${query}\``, key: query, name: camelName(query, "element") };
    }
    return null;
  }
  const chain = memberChain(value);
  if (chain && chain.at(-1) === "current" && chain.length >= 2) {
    const ref = chain.at(-2)!;
    return { label: `\`${chain.join(".")}\``, key: ref, ref, name: camelName(ref.replace(/Ref$/, ""), "element") };
  }
  if (t.isIdentifier(value) && depth < 2) {
    // const el = document.getElementById("x"); el.textContent = …
    const binding = path.scope.getBinding(value.name);
    const declarator = binding?.path.node;
    if (t.isVariableDeclarator(declarator) && declarator.init) {
      const found = describeTarget(binding!.path, declarator.init, depth + 1);
      if (found) return found;
    }
    return { label: `\`${value.name}\``, key: value.name, name: camelName(value.name.replace(/(El|Element|Node)$/, ""), "element") };
  }
  return null;
}

/** The JSX element the DOM code is aiming at, found by its id, class or ref. */
function findJsxTarget(ast: t.File, target: Target | null): t.JSXElement | null {
  if (!target) return null;
  let found: t.JSXElement | null = null;
  traverse(ast, {
    JSXElement(path) {
      const matches = path.node.openingElement.attributes.some((attribute) => {
        if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name)) return false;
        const name = attribute.name.name;
        const value = attribute.value;
        if (target.id && name === "id") return t.isStringLiteral(value) && value.value === target.id;
        if (target.className && name === "className") {
          return t.isStringLiteral(value) && value.value.split(/\s+/).includes(target.className);
        }
        if (target.ref && name === "ref") {
          return t.isJSXExpressionContainer(value) && t.isIdentifier(value.expression, { name: target.ref });
        }
        return false;
      });
      if (matches) {
        found = path.node;
        path.stop();
      }
    },
  });
  return found;
}

function tagOf(element: t.JSXElement | null) {
  const name = element?.openingElement.name;
  return t.isJSXIdentifier(name) ? name.name : "div";
}

/** The opening tag's attributes as written (`id="status" className="note"`), without the ref. */
function attributesOf(code: string, element: t.JSXElement | null) {
  if (!element) return "";
  return element.openingElement.attributes
    .filter((attribute) => !(t.isJSXAttribute(attribute) && t.isJSXIdentifier(attribute.name, { name: "ref" })))
    .map((attribute) => code.slice(attribute.start!, attribute.end!))
    .join(" ");
}

function domGuide({ ast, code, lines, components }: RuleContext, path: NodePath, change: DomChange): Guide {
  const component =
    components
      .filter((item) => item.path.node.start! <= path.node.start! && item.path.node.end! >= path.node.end!)
      .sort((a, b) => b.path.node.start! - a.path.node.start!)[0]?.name ?? "the component";
  const where = linesOf(lines, path.node);
  const target =
    "target" in change ? describeTarget(path, change.target) : change.kind === "query" ? describeTarget(path, path.node) : null;
  const element = findJsxTarget(ast, target);
  const tag = tagOf(element);
  const attributes = attributesOf(code, element);
  const open = `<${tag}${attributes ? ` ${attributes}` : ""}`;
  const elementLabel = element ? `\`${open}>\` (${linesOf(lines, element)})` : null;
  const effect = path.findParent(
    (parent) => parent.isCallExpression() && (isHookCall(parent.node, "useEffect") || isHookCall(parent.node, "useLayoutEffect")),
  );
  const statement = path.parentPath?.isExpressionStatement() ? path.parentPath.node : path.node;
  const what = target?.label ?? "an element";
  const id = `direct-dom-manipulation:${component}:${change.kind}:${target?.key ?? ("property" in change ? change.property : change.method)}`;

  const removeStep = (extra = ""): GuideStep =>
    effect
      ? {
          title: "Remove the DOM code",
          text: `Delete the effect on ${linesOf(lines, effect.node)} if changing the DOM was all it did.${extra}`,
          at: at(effect.node),
        }
      : {
          title: "Remove the DOM code",
          text: `Delete the DOM code on ${where}. React now draws the result, so nothing has to reach into the page.${extra}`,
          at: at(statement),
        };

  if (change.kind === "content" || change.kind === "style" || change.kind === "className" || change.kind === "value") {
    const valueText = snippet(code, change.value);
    const valueSource = code.slice(change.value.start!, change.value.end!);
    const property = change.property;
    const name =
      change.kind === "style"
        ? camelName(property)
        : change.kind === "value"
          ? (target?.name ?? "value")
          : change.kind === "className"
            ? `${target?.name ?? "element"}Class`
            : (target?.name ?? "text");
    const setter = setterName(name);
    const html = property === "innerHTML" || property === "outerHTML";
    const see: GuideStep = {
      title: "See what it changes",
      text:
        change.kind === "style"
          ? `${capital(where)} sets \`style.${property}\` of ${what} to \`${valueText}\`.`
          : change.kind === "value"
            ? `${capital(where)} sets \`.${property}\` of ${what} straight in the DOM.`
            : `${capital(where)} sets the ${html ? "HTML" : change.kind === "className" ? "classes" : "text"} of ${what} to \`${valueText}\`.`,
      at: at(path.node),
    };

    const valueSteps: GuideStep[] =
      effect && change.kind !== "value"
        ? [
            {
              title: "Work it out while rendering",
              text: "The value comes from data the component already has, so it needs no effect and no extra state. Compute it in the component's body.",
              code: `const ${name} = ${valueSource};`,
            },
          ]
        : [
            {
              title: "Keep the value in state",
              text: `Add a state variable for it in \`${component}\`.`,
              code: `const [${name}, ${setter}] = useState(${change.kind === "value" ? (property === "checked" ? "false" : '""') : '""'});`,
            },
            {
              title: "Set the state instead",
              text: `Replace the DOM change on ${where} with a call to \`${setter}\`.`,
              code: `${setter}(${valueSource});`,
              at: at(statement),
            },
          ];

    const render: GuideStep =
      change.kind === "style"
        ? {
            title: "Pass it as a style prop",
            text: `Give ${elementLabel ?? "the element"} a \`style\` prop that reads the value.`,
            code: `${open} style={{ ${/^[A-Za-z_$][\w$]*$/.test(property) ? (property === name ? name : `${property}: ${name}`) : `"${property}": ${name}`} }}>`,
            at: at(element),
          }
        : change.kind === "className"
          ? {
              title: "Pass it as className",
              text: `Give ${elementLabel ?? "the element"} \`className={${name}}\`.`,
              code: `<${tag} className={${name}}>`,
              at: at(element),
            }
          : change.kind === "value"
            ? {
                title: "Make it a controlled input",
                text: `Let React set the ${property === "checked" ? "checkbox" : "field"}: pass the state as \`${property}\` and update it in \`onChange\`.`,
                code:
                  property === "checked"
                    ? `<input type="checkbox" checked={${name}} onChange={(event) => ${setter}(event.target.checked)} />`
                    : `<input value={${name}} onChange={(event) => ${setter}(event.target.value)} />`,
                at: at(element),
              }
            : {
                title: "Render it in the JSX",
                text: `${element ? `Put \`{${name}}\` inside ${elementLabel}.` : `Render \`{${name}}\` where the element is in the JSX.`}${html ? " Render text or JSX; use `dangerouslySetInnerHTML` only for HTML you trust." : ""}`,
                code: `<${tag}${attributes ? ` ${attributes}` : ""}>{${name}}</${tag}>`,
                at: at(element),
              };

    return { id, steps: [see, ...valueSteps, render, removeStep()] };
  }

  if (change.kind === "classList") {
    const className = change.className ?? "active";
    const flag = `is${pascalName(className, "Active")}`;
    const setFlag = setterName(flag);
    const existing = element?.openingElement.attributes.find(
      (attribute): attribute is t.JSXAttribute => t.isJSXAttribute(attribute) && t.isJSXIdentifier(attribute.name, { name: "className" }),
    );
    const base = existing && t.isStringLiteral(existing.value) ? existing.value.value.split(/\s+/).filter((item) => item !== className).join(" ") : "";
    const next = change.method === "add" ? "true" : change.method === "remove" ? "false" : `(${flag}) => !${flag}`;
    return {
      id,
      steps: [
        {
          title: "See what it changes",
          text: `${capital(where)} calls \`classList.${change.method}(${change.className ? `"${className}"` : "…"})\` on ${what}, changing its classes behind React's back.`,
          at: at(path.node),
        },
        {
          title: "Keep a flag in state",
          text: `Store whether the \`${className}\` class is on.`,
          code: `const [${flag}, ${setFlag}] = useState(false);`,
        },
        {
          title: "Set the flag instead",
          text: `Replace the \`classList\` call on ${where}.`,
          code: `${setFlag}(${next});`,
          at: at(statement),
        },
        {
          title: "Compute className from it",
          text: `Let ${elementLabel ?? "the element"} pick its classes while rendering.`,
          code: `<${tag} className={${flag} ? "${base ? `${base} ` : ""}${className}" : "${base}"}>`,
          at: at(element),
        },
        removeStep(),
      ],
    };
  }

  if (change.kind === "insert") {
    const removes = /remove|replace/i.test(change.method);
    return {
      id,
      steps: [
        {
          title: "See what it changes",
          text: `${capital(where)} calls \`.${change.method}()\`${target ? ` on ${target.label}` : ""}, adding or removing page content by hand.`,
          at: at(path.node),
        },
        {
          title: "Keep the list in state",
          text: "Store the data the page shows (usually a list) instead of the DOM nodes.",
          code: "const [items, setItems] = useState([]);",
        },
        {
          title: "Change the data, not the DOM",
          text: `Replace the \`.${change.method}()\` call with a state update that makes a new list.`,
          code: removes ? "setItems(items.filter((item) => item.id !== id));" : "setItems([...items, newItem]);",
          at: at(statement),
        },
        {
          title: "Render the list",
          text: "Map the list to JSX; React adds and removes the elements for you.",
          code: "<ul>\n  {items.map((item) => (\n    <li key={item.id}>{item.text}</li>\n  ))}\n</ul>",
        },
        removeStep(),
      ],
    };
  }

  if (change.kind === "query") {
    const refName = `${target?.name ?? "element"}Ref`;
    const parent = path.parentPath;
    const used =
      parent?.isMemberExpression() && t.isIdentifier(parent.node.property) && !parent.parentPath?.isAssignmentExpression()
        ? parent.node.property.name
        : null;
    return {
      id,
      steps: [
        {
          title: "See what it looks up",
          text: `${capital(where)} finds ${what} with \`document.${change.method}()\`${used ? ` to use its \`.${used}\`` : ""}.`,
          at: at(path.node),
        },
        {
          title: "Create a ref",
          text: `Ask React for the element instead: add a ref in \`${component}\`.`,
          code: `const ${refName} = useRef(null);`,
        },
        {
          title: "Attach it in the JSX",
          text: element ? `Add \`ref={${refName}}\` to ${elementLabel}.` : `Add \`ref={${refName}}\` to the element you were looking up.`,
          code: `${open} ref={${refName}}>`,
          at: at(element),
        },
        {
          title: "Use the ref",
          text: `Use \`${refName}.current\` instead of the lookup${used ? `, for example \`${refName}.current.${used}\`` : ""}. Keep refs for things React can't do (focus, scroll, measuring); anything shown on screen belongs in state.`,
          code: used ? `${refName}.current.${used}${parent?.parentPath?.isCallExpression() ? "()" : ""};` : `${refName}.current`,
          at: at(statement),
        },
      ],
    };
  }

  if (change.kind === "findDOMNode") {
    return {
      id,
      steps: [
        {
          title: "See what it finds",
          text: `${capital(where)} calls \`findDOMNode()\`, which is deprecated and was removed in React 19.`,
          at: at(path.node),
        },
        {
          title: "Add a ref",
          text: "Create a ref for the element you need.",
          code: "const nodeRef = useRef(null); // createRef() in a class",
        },
        {
          title: "Attach and use it",
          text: "Put `ref={nodeRef}` on the element and use `nodeRef.current` where the code called `findDOMNode()`.",
          code: "<div ref={nodeRef}>…</div>",
        },
        removeStep(),
      ],
    };
  }

  // createElement / createTextNode / document.write / execCommand
  return {
    id,
    steps: [
      {
        title: "See what it builds",
        text: `${capital(where)} calls \`document.${"method" in change ? change.method : "createElement"}()\` to build page content by hand.`,
        at: at(path.node),
      },
      {
        title: "Write it as JSX",
        text: `Describe the content in \`${component}\`'s JSX instead. Use state for any part that changes.`,
        code: "const [items, setItems] = useState([]);\n\n<ul>\n  {items.map((item) => (\n    <li key={item.id}>{item.text}</li>\n  ))}\n</ul>",
      },
      removeStep(),
    ],
  };
}

function capital(text: string) {
  return text[0].toUpperCase() + text.slice(1);
}
