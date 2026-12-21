import * as t from "@babel/types";
import { memberChain } from "@/lib/detector/ast";
import { at, camelName, codeList, linesOf } from "@/lib/detector/guide";
import type { ComponentInfo } from "@/lib/detector/react";
import type { Guide, Rule, RuleContext, RuleHit } from "@/lib/detector/types";

/**
 * Inheritance Instead of Composition: a component that extends another component (not
 * React.Component / PureComponent) to reuse code. React recommends composition: props,
 * children, and custom hooks (ReactSniffer).
 */
export const inheritanceInsteadOfComposition: Rule = {
  id: "inheritance-instead-of-composition",
  reactOnly: true,
  detect(context) {
    const hits: RuleHit[] = [];
    for (const component of context.components) {
      if (component.kind !== "class" || component.extendsReact || !component.superClassName) continue;
      const superClass = (component.path.node as t.Class).superClass!;
      hits.push({
        message: `\`${component.name}\` extends \`${component.superClassName}\` to reuse its code. Compose components with props, children or hooks instead.`,
        from: superClass.start!,
        to: superClass.end!,
        guide: compositionGuide(context, component, superClass),
      });
    }
    return hits;
  },
};

// ───────────── Step-by-step guide ─────────────

/** Methods of a class (`render() {}`, `handleClick = () => {}`), by name. */
function methodsOf(node: t.Class) {
  const methods = new Map<string, t.Node>();
  for (const member of node.body.body) {
    if (!(t.isClassMethod(member) || t.isClassProperty(member)) || member.computed || !t.isIdentifier(member.key)) continue;
    const isMethod = t.isClassMethod(member) ? member.kind === "method" : t.isFunction(member.value);
    if (isMethod) methods.set(member.key.name, member);
  }
  return methods;
}

function compositionGuide({ lines, components }: RuleContext, child: ComponentInfo, superClass: t.Node): Guide {
  const name = child.name;
  const base = child.superClassName!;
  const parent = components.find((component) => component.kind === "class" && component.name === base);
  const own = methodsOf(child.path.node as t.Class);
  const inherited = parent ? methodsOf(parent.path.node as t.Class) : new Map<string, t.Node>();
  const replaced = [...own.keys()].filter((method) => inherited.has(method));

  // this.method() and super.method() calls that reach into the parent class.
  const borrowed: string[] = [];
  let firstBorrowed: t.Node | undefined;
  child.path.traverse({
    CallExpression(path) {
      const chain = memberChain(path.node.callee);
      const callee = path.node.callee;
      const method =
        chain?.length === 2 && chain[0] === "this" && inherited.has(chain[1]) && !own.has(chain[1])
          ? chain[1]
          : t.isMemberExpression(callee) && t.isSuper(callee.object) && t.isIdentifier(callee.property)
            ? callee.property.name
            : null;
      if (!method || borrowed.includes(method)) return;
      borrowed.push(method);
      firstBorrowed ??= path.node;
    },
  });

  // "DangerButton" extends "Button": the difference is probably "danger".
  const difference = name.endsWith(base) && name.length > base.length ? camelName(name.slice(0, -base.length)) : "special";
  const uses: string[] = [];
  if (replaced.length) uses.push(`replaces ${codeList(replaced.map((method) => `${method}()`))}`);
  if (borrowed.length) uses.push(`calls ${codeList(borrowed.map((method) => `${method}()`))} from it`);

  return {
    id: `inheritance-instead-of-composition:${name}`,
    steps: [
      {
        title: `See what ${name} takes from ${base}`,
        text: parent
          ? uses.length
            ? `\`${name}\` extends \`${base}\` (${linesOf(lines, parent.path.node)}) and ${uses.join(" and ")}.`
            : `\`${name}\` extends \`${base}\` (${linesOf(lines, parent.path.node)}) and only inherits its methods.`
          : `\`${base}\` isn't in this file. Open it and note which methods \`${name}\` replaces or calls.`,
        at: at(superClass),
      },
      {
        title: `Give ${base} a prop for the difference`,
        text: replaced.includes("render")
          ? `\`${name}\` replaces \`render()\` to draw a slightly different version. Let \`${base}\` take that difference as a prop (or as \`children\`), so one component draws both.`
          : `Turn what \`${name}\` changes into props or \`children\` of \`${base}\`, so callers can change it without a subclass.`,
        code: `<${base} variant="${difference}" />`,
        at: at(parent?.nameNode),
      },
      {
        title: `Render ${base} inside ${name}`,
        text: `Make \`${name}\` a component of its own (a function, or a class that extends \`Component\`) that renders \`<${base}>\` with the props that make it different.`,
        code: `function ${name}(props) {\n  return <${base} {...props} variant="${difference}" />;\n}`,
        at: at(child.nameNode),
      },
      ...(borrowed.length
        ? [
            {
              title: "Share logic without a parent class",
              text: `Move ${codeList(borrowed.map((method) => `${method}()`))} into a plain function or a custom hook that both components call.`,
              code: `function ${borrowed[0]}(/* what it needs */) {\n  // the shared logic, moved out of ${base}\n}`,
              at: at(firstBorrowed),
            },
          ]
        : []),
      {
        title: "Check the result",
        text: `The finding goes away once \`${name}\` no longer extends \`${base}\`. Components should only extend \`Component\` or \`PureComponent\`.`,
        at: at(superClass),
      },
    ],
  };
}
