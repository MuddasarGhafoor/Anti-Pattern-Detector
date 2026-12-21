import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { calleeName, containsJsx, memberChain, usesThis } from "@/lib/detector/ast";
import { at, codeList, joinList, linesOf, namesObject, pascalName, plural } from "@/lib/detector/guide";
import { componentBody, type ComponentInfo } from "@/lib/detector/react";
import { lineCount, methodCount } from "@/lib/rules/abeera/size";
import type { Guide, GuideStep, Rule, RuleContext, RuleHit } from "@/lib/detector/types";

/**
 * Large Component: a component with too many lines or methods (ReactSniffer thresholds:
 * 128 lines, 4 methods). Big components mix concerns and are hard to test.
 */
export const largeComponent: Rule = {
  id: "large-component",
  reactOnly: true,
  detect(context) {
    const { components, settings } = context;
    const hits: RuleHit[] = [];
    for (const component of components) {
      const lines = lineCount(component);
      const methods = methodCount(component);
      const reasons: string[] = [];
      if (lines > settings.largeComponentLines) reasons.push(`${lines} lines (limit ${settings.largeComponentLines})`);
      if (methods > settings.largeComponentMethods) {
        reasons.push(`${methods} ${component.kind === "class" ? "methods" : "inner functions"} (limit ${settings.largeComponentMethods})`);
      }
      if (reasons.length === 0) continue;
      hits.push({
        message: `\`${component.name}\` is large: ${reasons.join(" and ")}. Split it into smaller components or hooks.`,
        from: component.nameNode.start!,
        to: component.nameNode.end!,
        line: component.startLine,
        endLine: component.endLine,
        guide: component.kind === "function" ? functionGuide(context, component) : classGuide(context, component),
      });
    }
    return hits;
  },
};

// ───────────── Step-by-step guides ─────────────

type Range = { from: number; to: number };

const tagParts: Record<string, string> = {
  header: "Header",
  footer: "Footer",
  nav: "Nav",
  form: "Form",
  ul: "List",
  ol: "List",
  table: "Table",
  section: "Section",
  aside: "Sidebar",
  main: "Content",
  dialog: "Dialog",
  article: "Article",
  menu: "Menu",
};

/** "TodoPage" → "Todo", for naming the new pieces. */
function stemOf(name: string) {
  const stem = name.replace(/(Page|Screen|View|Container|Component|Layout|Wrapper)$/, "");
  return stem || name;
}

function spanOf(node: t.Node) {
  return node.loc!.end.line - node.loc!.start.line + 1;
}

function rangeOf(nodes: t.Node[]): Range | undefined {
  return nodes.length ? { from: nodes[0].start!, to: nodes.at(-1)!.end! } : undefined;
}

function stringAttribute(element: t.JSXElement, name: string) {
  for (const attribute of element.openingElement.attributes) {
    if (t.isJSXAttribute(attribute) && t.isJSXIdentifier(attribute.name, { name }) && t.isStringLiteral(attribute.value)) {
      return attribute.value.value;
    }
  }
  return null;
}

function tagName(element: t.JSXElement) {
  const name = element.openingElement.name;
  return t.isJSXIdentifier(name) ? name.name : null;
}

/** The JSX a function returns at its top level, skipping a wrapper that holds everything. */
function rootJsx(fn: NodePath<t.Function>): NodePath<t.JSXElement | t.JSXFragment> | null {
  const body = fn.get("body");
  let value: NodePath | null = null;
  if (body.isBlockStatement()) {
    const statements = body.get("body");
    for (let index = statements.length - 1; index >= 0; index--) {
      const statement = statements[index];
      if (statement.isReturnStatement() && statement.node.argument) {
        value = statement.get("argument") as NodePath;
        break;
      }
    }
  } else {
    value = body;
  }
  if (!value || !(value.isJSXElement() || value.isJSXFragment())) return null;
  let root = value as NodePath<t.JSXElement | t.JSXFragment>;
  for (let depth = 0; depth < 2; depth++) {
    const children = root.get("children").filter((child) => !(child.isJSXText() && child.node.value.trim() === ""));
    if (children.length !== 1 || !children[0].isJSXElement()) break;
    const tag = tagName(children[0].node);
    if (!tag || !/^[a-z]/.test(tag)) break;
    root = children[0];
  }
  return root;
}

type Part = { name: string; element: t.JSXElement; props: { name: string; value: string }[] };

/** Big blocks of plain JSX (not components yet) that could become components. */
function jsxParts(root: NodePath<t.JSXElement | t.JSXFragment> | null, stem: string, scope: NodePath<t.Function>): Part[] {
  if (!root) return [];
  const children = root
    .get("children")
    .filter((child): child is NodePath<t.JSXElement> => child.isJSXElement() && /^[a-z]/.test(tagName(child.node) ?? ""));
  const total = spanOf(root.node);
  const minimum = Math.max(5, Math.round(total * 0.15));
  const big = children
    .filter((child) => spanOf(child.node) >= minimum)
    .sort((a, b) => spanOf(b.node) - spanOf(a.node))
    .slice(0, 3)
    .sort((a, b) => a.node.start! - b.node.start!);

  const taken = new Set<string>();
  return big.map((child) => {
    const element = child.node;
    const label = stringAttribute(element, "className")?.split(/\s+/)[0] ?? stringAttribute(element, "id");
    let base = label ? pascalName(label, "") : tagParts[tagName(element) ?? ""] ?? "Part";
    if (!base.startsWith(stem)) base = `${stem}${base}`;
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
    taken.add(name);
    return { name, element, props: valuesUsed(child, scope) };
  });
}

/** Values from the component that a piece of JSX reads: its state, props, handlers and `this.x`. */
function valuesUsed(path: NodePath, owner: NodePath<t.Function>) {
  const used = new Map<string, string>();
  path.traverse({
    Identifier(inner) {
      if (!inner.isReferencedIdentifier() || used.has(inner.node.name)) return;
      const binding = inner.scope.getBinding(inner.node.name);
      if (binding && binding.scope === owner.scope) used.set(inner.node.name, inner.node.name);
    },
    MemberExpression(inner) {
      const chain = memberChain(inner.node);
      if (!chain || chain[0] !== "this" || inner.parentPath.isMemberExpression({ object: inner.node })) return;
      const source = chain.length >= 3 && (chain[1] === "state" || chain[1] === "props") ? chain.slice(0, 3) : chain.slice(0, 2);
      const name = source.at(-1)!;
      if (source.length >= 2 && !used.has(name)) used.set(name, source.join("."));
    },
  });
  return [...used].map(([name, value]) => ({ name, value }));
}

function propList(props: Part["props"], max = 4) {
  const shown = props.slice(0, max).map((prop) => prop.name);
  return shown.length ? `{ ${shown.join(", ")}${props.length > max ? ", …" : ""} }` : "";
}

function usageOf(part: Part, max = 3) {
  const attributes = part.props.slice(0, max).map((prop) => ` ${prop.name}={${prop.value}}`).join("");
  return `<${part.name}${attributes}${part.props.length > max ? " …" : ""} />`;
}

function openingText(code: string, element: t.JSXElement) {
  const text = code.slice(element.openingElement.start!, element.openingElement.end!).replace(/\s+/g, " ");
  return text.length > 48 ? `${text.slice(0, 46)}…>` : text;
}

function partStep(code: string, lines: RuleContext["lines"], parts: Part[]): GuideStep | null {
  if (parts.length === 0) return null;
  const [first] = parts;
  const tag = tagName(first.element)!;
  const described = parts.map((part) => `\`<${tagName(part.element)}>\` (${linesOf(lines, part.element)})`);
  return {
    title: "Split the JSX into parts",
    text: `${joinList(described)} ${parts.length === 1 ? "is a big block that can" : "are big blocks that can each"} become a component of ${parts.length === 1 ? "its" : "their"} own, such as ${codeList(parts.map((part) => part.name))}. Pass each one only the values it shows.`,
    code: [
      `function ${first.name}(${propList(first.props)}) {`,
      "  return (",
      `    ${openingText(code, first.element)}`,
      "      {/* the JSX you moved */}",
      `    </${tag}>`,
      "  );",
      "}",
    ].join("\n"),
    at: { from: first.element.start!, to: first.element.end! },
  };
}

function sizeStep({ lines, settings }: RuleContext, component: ComponentInfo, methods: string[], methodWord: string): GuideStep {
  const size = lineCount(component);
  const parts = [
    `${plural(size, "line")} (limit ${settings.largeComponentLines}${size > settings.largeComponentLines ? ", over" : ""})`,
    `${plural(methods.length, methodWord)} (limit ${settings.largeComponentMethods}${methods.length > settings.largeComponentMethods ? ", over" : ""})`,
  ];
  return {
    title: "See where the size comes from",
    text: `\`${component.name}\` (${linesOf(lines, component.path.node)}) has ${parts.join(" and ")}${methods.length ? `: ${codeList(methods, 6)}` : ""}.`,
    at: at(component.nameNode),
  };
}

function checkStep({ settings }: RuleContext, component: ComponentInfo, methodWord: string): GuideStep {
  return {
    title: "Check the size",
    text: `The finding goes away once \`${component.name}\` has at most ${settings.largeComponentLines} lines and ${plural(settings.largeComponentMethods, methodWord)}. You can change these limits in the detector's settings.`,
    at: at(component.nameNode),
  };
}

/** Names a statement declares (`const [a, setA] = …` → a, setA; `function f() {}` → f). */
function declaredNames(statement: NodePath<t.Statement>) {
  if (statement.isFunctionDeclaration()) return statement.node.id ? [statement.node.id.name] : [];
  if (statement.isVariableDeclaration()) {
    return statement.node.declarations.flatMap((declarator) => Object.keys(t.getBindingIdentifiers(declarator.id)));
  }
  return [];
}

function isFunctionStatement(statement: NodePath<t.Statement>) {
  if (statement.isFunctionDeclaration()) return true;
  return (
    statement.isVariableDeclaration() &&
    statement.node.declarations.some((declarator) => t.isArrowFunctionExpression(declarator.init) || t.isFunctionExpression(declarator.init))
  );
}

/** One short line that stands for a statement in a code sketch (function bodies become `{ … }`). */
function sketch(code: string, statement: t.Statement) {
  const text = code.slice(statement.start!, statement.end!).replace(/\s+/g, " ").trim();
  const isFunction =
    t.isFunctionDeclaration(statement) ||
    (t.isVariableDeclaration(statement) && statement.declarations.some((declarator) => t.isFunction(declarator.init)));
  if (text.length <= 64 && !isFunction) return text;
  if (t.isFunctionDeclaration(statement)) {
    return `function ${statement.id?.name ?? ""}(${statement.params.map((param) => code.slice(param.start!, param.end!)).join(", ")}) { … }`;
  }
  if (t.isVariableDeclaration(statement) && statement.declarations.length === 1) {
    const [declarator] = statement.declarations;
    const id = code.slice(declarator.id.start!, declarator.id.end!);
    const init = declarator.init;
    if (t.isArrowFunctionExpression(init) || t.isFunctionExpression(init)) {
      return `${statement.kind} ${id} = (${init.params.map((param) => code.slice(param.start!, param.end!)).join(", ")}) => { … };`;
    }
    if (t.isCallExpression(init)) return `${statement.kind} ${id} = ${code.slice(init.callee.start!, init.callee.end!)}(…);`;
    return `${statement.kind} ${id} = …;`;
  }
  if (t.isExpressionStatement(statement) && t.isCallExpression(statement.expression)) {
    const call = statement.expression;
    const deps = call.arguments[1];
    return `${code.slice(call.callee.start!, call.callee.end!)}(() => { … }${deps ? `, ${code.slice(deps.start!, deps.end!)}` : ""});`;
  }
  return `${text.slice(0, 62)}…`;
}

function functionGuide(context: RuleContext, component: ComponentInfo): Guide {
  const { code, lines } = context;
  const name = component.name;
  const stem = stemOf(name);
  const fn = component.path as NodePath<t.Function>;
  const body = componentBody(component);

  const logic: NodePath<t.Statement>[] = [];
  const helpers: NodePath<t.Statement>[] = [];
  const functions: string[] = [];
  for (const statement of body) {
    if (statement.isReturnStatement() || statement.isIfStatement()) continue;
    const isFunction = isFunctionStatement(statement);
    if (isFunction) functions.push(...declaredNames(statement));
    if (containsJsx(statement)) {
      if (isFunction) helpers.push(statement);
      continue;
    }
    if (statement.isVariableDeclaration() || statement.isFunctionDeclaration() || statement.isExpressionStatement()) logic.push(statement);
  }

  // The custom hook: what it declares, what the rest of the component still needs, and what it needs from props.
  const logicNodes = logic.map((statement) => statement.node);
  const inside = (node: t.Node) => logicNodes.some((statement) => node.start! >= statement.start! && node.end! <= statement.end!);
  const declared = logic.flatMap(declaredNames);
  const returned = declared.filter((declaredName) =>
    fn.scope.getBinding(declaredName)?.referencePaths.some((reference) => !inside(reference.node)),
  );
  const fromProps: string[] = [];
  for (const statement of logic) {
    statement.traverse({
      Identifier(inner) {
        if (!inner.isReferencedIdentifier()) return;
        const binding = inner.scope.getBinding(inner.node.name);
        if (binding?.kind === "param" && binding.scope === fn.scope && !fromProps.includes(inner.node.name)) fromProps.push(inner.node.name);
      },
    });
  }
  const firstParam = fn.node.params[0];
  const hookArgument = fromProps.length === 0 ? "" : t.isIdentifier(firstParam) ? firstParam.name : `{ ${fromProps.join(", ")} }`;
  let firstState: string | null = null;
  for (const statement of logic) {
    if (!statement.isVariableDeclaration()) continue;
    const [declarator] = statement.node.declarations;
    if (t.isArrayPattern(declarator?.id) && t.isIdentifier(declarator.id.elements[0]) && t.isCallExpression(declarator.init)) {
      firstState = declarator.id.elements[0].name;
      break;
    }
  }
  const hook = `use${firstState ? pascalName(firstState) : stem}`;
  const movedLines = logic.reduce((sum, statement) => sum + spanOf(statement.node), 0);
  const useHook = logic.length >= 2 && movedLines >= 4;

  // State from hooks (without setters: `todos`, not `setTodos`) and values worked out from it.
  const states: string[] = [];
  const values: string[] = [];
  for (const statement of logic) {
    if (!statement.isVariableDeclaration() || isFunctionStatement(statement)) continue;
    for (const declarator of statement.node.declarations) {
      const fromHook = t.isCallExpression(declarator.init) && /^use[A-Z]/.test(calleeName(declarator.init.callee) ?? "");
      const names =
        fromHook && t.isArrayPattern(declarator.id) && t.isIdentifier(declarator.id.elements[0])
          ? [declarator.id.elements[0].name]
          : Object.keys(t.getBindingIdentifiers(declarator.id));
      (fromHook ? states : values).push(...names);
    }
  }
  const handlers = logic.filter(isFunctionStatement).flatMap(declaredNames);
  const shownLogic = logic.slice(0, 7).map((statement) => `  ${sketch(code, statement.node)}`);
  const returnedNames = returned.length > 10 ? [...returned.slice(0, 10), "…"] : returned;

  const hookStep: GuideStep | null = useHook
    ? {
        title: "Move the logic into a custom hook",
        text: `Put ${joinList(
          [
            states.length ? `the state (${codeList(states, 4)})` : "",
            values.length ? `the values worked out from it (${codeList(values, 3)})` : "",
            handlers.length ? `the functions that change it (${codeList(handlers, 5)})` : "",
          ].filter(Boolean),
        ) || "the logic"} in a hook called \`${hook}\`. It returns what the JSX needs and moves about ${plural(movedLines, "line")} out of \`${name}\`.`,
        code: [
          `function ${hook}(${hookArgument}) {`,
          ...shownLogic,
          ...(logic.length > 7 ? [`  // … and ${plural(logic.length - 7, "more statement")}`] : []),
          `  return ${namesObject(returnedNames)};`,
          "}",
        ].join("\n"),
        at: rangeOf(logicNodes),
      }
    : null;

  const helperNames = helpers.flatMap(declaredNames);
  const helperComponents = helperNames.map((helper) => {
    const base = pascalName(helper.replace(/^render(?=[A-Z])/, ""), "Part");
    return base.startsWith(stem) ? base : `${stem}${base}`;
  });
  const helperStep: GuideStep | null = helpers.length
    ? {
        title: "Turn render helpers into components",
        text: `${codeList(helperNames)} ${helpers.length === 1 ? "returns" : "return"} JSX. Make ${helpers.length === 1 ? "it a component" : "each one a component"} (${codeList(helperComponents)}) and render ${helpers.length === 1 ? "it" : "them"} with props instead of calling ${helpers.length === 1 ? "it" : "them"}.`,
        code: (() => {
          const props = valuesUsed(helpers[0], fn);
          const params = helpers[0].isFunctionDeclaration()
            ? helpers[0].node.params
            : ((helpers[0].node as t.VariableDeclaration).declarations[0].init as t.Function).params;
          const names = [...params.flatMap((param) => Object.keys(t.getBindingIdentifiers(param))), ...props.map((prop) => prop.name)];
          const unique = [...new Set(names)].slice(0, 4);
          return [
            `function ${helperComponents[0]}(${unique.length ? `{ ${unique.join(", ")} }` : ""}) {`,
            "  return (/* the JSX it returned */);",
            "}",
            "",
            `// In ${name}: <${helperComponents[0]}${unique.slice(0, 2).map((prop) => ` ${prop}={${prop}}`).join("")} />`,
          ].join("\n");
        })(),
        at: rangeOf([helpers[0].node]),
      }
    : null;

  const root = rootJsx(fn);
  const parts = jsxParts(root, stem, fn);
  const jsxStep = partStep(code, lines, parts);

  const steps: GuideStep[] = [sizeStep(context, component, functions, "inner function")];
  if (hookStep) steps.push(hookStep);
  if (helperStep) steps.push(helperStep);
  if (jsxStep) steps.push(jsxStep);

  if (hookStep || helperStep || jsxStep) {
    const rootElement = root?.node;
    const rootTag = rootElement && t.isJSXElement(rootElement) ? tagName(rootElement) : null;
    const rendered = parts.length
      ? [
          `    ${rootElement && t.isJSXElement(rootElement) ? openingText(code, rootElement) : "<>"}`,
          ...parts.map((part) => `      ${usageOf(part)}`),
          `    ${rootTag ? `</${rootTag}>` : "</>"}`,
        ]
      : [`    ${rootElement && t.isJSXElement(rootElement) ? (rootElement.openingElement.selfClosing ? `<${rootTag} … />` : `${openingText(code, rootElement)}…</${rootTag}>`) : "<>…</>"}`];
    steps.push({
      title: "Use the new pieces",
      text: `\`${name}\` then ${[hookStep ? `calls \`${hook}()\`` : "", parts.length || helpers.length ? "renders the new components" : ""].filter(Boolean).join(" and ")}, so it only puts the pieces together.`,
      code: [
        `function ${name}(${fn.node.params[0] ? code.slice(fn.node.params[0].start!, fn.node.params[0].end!).replace(/\s+/g, " ") : ""}) {`,
        ...(hookStep ? [`  const ${namesObject(returnedNames)} = ${hook}(${hookArgument});`] : []),
        "  return (",
        ...rendered,
        "  );",
        "}",
      ].join("\n"),
      at: at(component.nameNode),
    });
  } else {
    steps.push({
      title: "Split it by job",
      text: `Look for the separate jobs \`${name}\` does (loading data, handling a form, showing a list) and give each one its own component or custom hook.`,
      at: at(component.nameNode),
    });
  }

  steps.push(checkStep(context, component, "inner function"));
  return { id: `large-component:${name}`, steps };
}

function classGuide(context: RuleContext, component: ComponentInfo): Guide {
  const { code, lines } = context;
  const name = component.name;
  const stem = stemOf(name);
  const members = (component.path as NodePath<t.Class>).get("body").get("body");

  const methods: { name: string; node: t.Node; fn: NodePath<t.Function> }[] = [];
  let render: NodePath<t.Function> | null = null;
  for (const member of members) {
    let fn: NodePath<t.Function> | null = null;
    if (member.isClassMethod() && member.node.kind === "method") fn = member;
    else if (member.isClassProperty()) {
      const value = member.get("value");
      if (value.isArrowFunctionExpression() || value.isFunctionExpression()) fn = value;
    }
    const key = (member.node as t.ClassMethod | t.ClassProperty).key;
    if (!fn || !t.isIdentifier(key)) continue;
    if (key.name === "render") render = fn;
    else methods.push({ name: key.name, node: member.node, fn });
  }
  const lifecycle = /^(componentDidMount|componentDidUpdate|componentWillUnmount|shouldComponentUpdate|getSnapshotBeforeUpdate|componentDidCatch|UNSAFE_\w+)$/;
  const plain = methods.filter((method) => !lifecycle.test(method.name) && !usesThis(method.fn));

  const steps: GuideStep[] = [sizeStep(context, component, methods.map((method) => method.name), "method")];
  if (plain.length) {
    steps.push({
      title: "Move helpers out of the class",
      text: `${codeList(plain.map((method) => method.name))} ${plain.length === 1 ? "doesn't" : "don't"} use \`this\`, so ${plain.length === 1 ? "it can be a plain function" : "they can be plain functions"} outside the class (or in a utils file). Then call \`${plain[0].name}(…)\` instead of \`this.${plain[0].name}(…)\`.`,
      code: plain
        .slice(0, 4)
        .map(
          (method) =>
            `function ${method.name}(${method.fn.node.params.map((param) => code.slice(param.start!, param.end!)).join(", ")}) { … }`,
        )
        .join("\n"),
      at: at(plain[0].node),
    });
  }

  const parts = render ? jsxParts(rootJsx(render), stem, render) : [];
  const jsxStep = partStep(code, lines, parts);
  if (jsxStep) {
    jsxStep.title = "Split render() into parts";
    jsxStep.code += `\n\n// In render(): ${usageOf(parts[0], 2)}`;
    steps.push(jsxStep);
  }

  const rest = methods.filter((method) => !plain.includes(method)).map((method) => method.name);
  steps.push({
    title: "Group the rest by job",
    text: rest.length
      ? `The other methods (${codeList(rest, 5)}) handle different jobs. Move each job (loading data, a form, a list) into a child component that owns its state, or turn \`${name}\` into a function component and move the logic into custom hooks such as \`use${stem}\`.`
      : `Give each job \`${name}\` does its own child component, or turn it into a function component with custom hooks.`,
    at: at(component.nameNode),
  });
  steps.push(checkStep(context, component, "method"));
  return { id: `large-component:${name}`, steps };
}
