import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { capitalize, memberChain, returnsJsx, uniqueName } from "@/lib/detector/ast";
import { applyEdits, indentAt, indentUnit, lineStartOf, reindent, removeNode, source } from "@/lib/detector/edits";
import { componentBody, type ComponentInfo } from "@/lib/detector/react";
import type { Fix, Rule, RuleHit, TextEdit } from "@/lib/detector/types";

/** renderUserList → UserList, header → Header. */
function componentNameFor(name: string, code: string) {
  const base = name.replace(/^render(?=[A-Z])/, "") || name;
  return uniqueName(capitalize(base), code);
}

/** The top-level statement a component is declared in (including `export`). */
function topStatement(path: NodePath): NodePath {
  let current = path;
  while (current.parentPath && !current.parentPath.isProgram()) current = current.parentPath;
  return current;
}

type Prop = { name: string; value: string };

/** `<Header title={this.props.title} />` */
function elementFor(name: string, props: Prop[]) {
  const attrs = props.map((prop) => ` ${prop.name}={${prop.value}}`).join("");
  return `<${name}${attrs} />`;
}

/** Replaces a call with the new element (dropping `{ }` when the call sat inside JSX). */
function callReplacement(call: NodePath, element: string): TextEdit {
  const container = call.parentPath;
  if (container?.isJSXExpressionContainer()) {
    return { from: container.node.start!, to: container.node.end!, insert: element };
  }
  return { from: call.node.start!, to: call.node.end!, insert: element };
}

/** Builds `function Name({ a, b }) { ... }` placed above the component, re-indented. */
function newComponentText(
  code: string,
  name: string,
  props: Prop[],
  bodyText: string,
  fromIndent: string,
  toIndent: string,
) {
  const params = props.length ? `{ ${props.map((prop) => prop.name).join(", ")} }` : "";
  return `${toIndent}function ${name}(${params}) ${reindent(bodyText, fromIndent, toIndent)}\n\n`;
}

/**
 * Whether code outside the class could depend on the method: a subclass (which may call or
 * override it) or any `.methodName` access elsewhere in the file.
 */
function usedOutsideClass(classPath: NodePath<t.Class>, methodName: string): boolean {
  const className = classPath.node.id?.name;
  const program = classPath.findParent((path) => path.isProgram());
  if (!program) return true;
  let used = false;
  program.traverse({
    Class(path) {
      if (path.node !== classPath.node && className && t.isIdentifier(path.node.superClass, { name: className })) used = true;
    },
    "MemberExpression|OptionalMemberExpression"(path) {
      const node = path.node as t.MemberExpression | t.OptionalMemberExpression;
      if (node.computed || !t.isIdentifier(node.property, { name: methodName })) return;
      if (!path.isDescendant(classPath)) used = true;
    },
  });
  return used;
}

/** Class method that returns JSX → a function component above the class. */
function extractClassMethod(
  code: string,
  component: ComponentInfo,
  member: NodePath<t.ClassMethod | t.ClassProperty>,
  fn: NodePath<t.Function>,
  methodName: string,
): Fix | undefined {
  if (fn.node.params.length > 0 || fn.node.async || fn.node.generator) return undefined;
  const classPath = component.path as NodePath<t.Class>;

  // Every use must be a plain call: this.renderHeader()
  const calls: NodePath[] = [];
  let other = false;
  classPath.traverse({
    MemberExpression(path) {
      const chain = memberChain(path.node);
      if (!chain || chain.length !== 2 || chain[0] !== "this" || chain[1] !== methodName) return;
      if (path.isDescendant(member)) {
        other = true;
        return;
      }
      const call = path.parentPath;
      if (call.isCallExpression() && path.key === "callee" && call.node.arguments.length === 0) calls.push(call);
      else other = true;
    },
  });
  if (other || calls.length === 0) return undefined;
  if (usedOutsideClass(classPath, methodName)) return undefined;

  // What the method reads from `this` becomes props.
  const arrowFields = new Set(
    classPath.node.body.body
      .filter((item): item is t.ClassProperty => t.isClassProperty(item) && t.isArrowFunctionExpression(item.value) && t.isIdentifier(item.key))
      .map((item) => (item.key as t.Identifier).name),
  );
  const props = new Map<string, string>();
  const bodyEdits: TextEdit[] = [];
  const body = fn.node.body as t.BlockStatement;
  let unsafe = false;

  fn.get("body").traverse({
    Function(path) {
      if (!path.isArrowFunctionExpression()) path.skip();
    },
    ThisExpression(path) {
      let outer: NodePath = path;
      while (outer.parentPath?.isMemberExpression() && outer.key === "object" && !outer.parentPath.node.computed) {
        outer = outer.parentPath;
      }
      const chain = memberChain(outer.node);
      let name: string | null = null;
      let value = "";
      let replaced: NodePath = outer;
      if (chain && (chain[1] === "props" || chain[1] === "state") && chain.length >= 3) {
        name = chain[2];
        value = `this.${chain[1]}.${chain[2]}`;
        // Replace only `this.props.x`, keeping any `.more` after it.
        replaced = outer;
        while (replaced.isMemberExpression() && memberChain(replaced.node)!.length > 3) replaced = replaced.get("object") as NodePath;
      } else if (chain && chain.length >= 2 && arrowFields.has(chain[1])) {
        name = chain[1];
        value = `this.${chain[1]}`;
        replaced = outer;
        while (replaced.isMemberExpression() && memberChain(replaced.node)!.length > 2) replaced = replaced.get("object") as NodePath;
      }
      if (!name) {
        unsafe = true;
        path.stop();
        return;
      }
      if (props.has(name) && props.get(name) !== value) {
        unsafe = true;
        path.stop();
        return;
      }
      props.set(name, value);
      bodyEdits.push({ from: replaced.node.start! - body.start!, to: replaced.node.end! - body.start!, insert: name });
    },
  });
  if (unsafe) return undefined;

  const name = componentNameFor(methodName, code);
  const propList = [...props].map(([prop, value]) => ({ name: prop, value }));
  const statement = topStatement(classPath);
  const bodyText = applyEdits(source(code, body), bodyEdits);
  const methodIndent = indentAt(code, member.node.start!);
  const classIndent = indentAt(code, statement.node.start!);
  const at = lineStartOf(code, statement.node.start!);

  return {
    label: `Extract <${name} />`,
    edits: [
      { from: at, to: at, insert: newComponentText(code, name, propList, bodyText, methodIndent, classIndent) },
      removeNode(code, member.node),
      ...calls.map((call) => callReplacement(call, elementFor(name, propList))),
    ],
  };
}

/** A helper inside a function component that returns JSX → its own component. */
function extractInnerFunction(
  code: string,
  component: ComponentInfo,
  statement: NodePath<t.Statement>,
  fn: NodePath<t.Function>,
  helperName: string,
): Fix | undefined {
  const node = fn.node;
  if (node.async || node.generator || node.params.some((param) => !t.isIdentifier(param))) return undefined;
  const componentFn = component.path as NodePath<t.Function>;
  const binding = statement.scope.getBinding(helperName);
  if (!binding || binding.constantViolations.length > 0) return undefined;

  // Every use must be a call with one argument per parameter.
  const calls: NodePath<t.CallExpression>[] = [];
  for (const reference of binding.referencePaths) {
    const call = reference.parentPath;
    if (!call?.isCallExpression() || reference.key !== "callee") return undefined;
    if (call.node.arguments.length !== node.params.length || call.isDescendant(fn)) return undefined;
    calls.push(call);
  }
  if (calls.length === 0) return undefined;

  // Variables from the component that the helper reads become props too.
  const closure = new Set<string>();
  let usesThis = false;
  fn.traverse({
    ThisExpression() {
      usesThis = true;
    },
    ReferencedIdentifier(path) {
      const name = (path.node as t.Identifier).name;
      const declared = path.scope.getBinding(name);
      if (!declared) return;
      if (declared.identifier === binding.identifier) {
        usesThis = true; // recursive helper: leave it alone
        return;
      }
      const inComponent = declared.scope.path.isDescendant(componentFn) || declared.scope.path.node === componentFn.node;
      const inHelper = declared.scope.path.node === node || declared.scope.path.isDescendant(fn);
      if (inComponent && !inHelper) closure.add(name);
    },
  });
  if (usesThis) return undefined;

  const params = node.params.map((param) => (param as t.Identifier).name);
  if (params.some((param) => closure.has(param))) return undefined;

  const name = componentNameFor(helperName, code);
  const top = topStatement(componentFn);
  const helperIndent = indentAt(code, statement.node.start!);
  const topIndent = indentAt(code, top.node.start!);
  const unit = indentUnit(code);
  const bodyText = t.isBlockStatement(node.body)
    ? source(code, node.body)
    : `{\n${helperIndent}${unit}return ${source(code, node.body)};\n${helperIndent}}`;
  const propNames = [...closure, ...params].map((prop) => ({ name: prop, value: prop }));
  const at = lineStartOf(code, top.node.start!);

  const edits: TextEdit[] = [
    { from: at, to: at, insert: newComponentText(code, name, propNames, bodyText, helperIndent, topIndent) },
    removeNode(code, statement.node),
  ];
  for (const call of calls) {
    const props = [
      ...[...closure].map((prop) => ({ name: prop, value: prop })),
      ...params.map((param, index) => ({ name: param, value: source(code, call.node.arguments[index]) })),
    ];
    edits.push(callReplacement(call, elementFor(name, props)));
  }
  return {
    label: `Extract <${name} />`,
    edits,
    caution: "If it rendered list items, move the `key` prop onto the new element.",
  };
}

function checkClass(component: ComponentInfo, code: string, hits: RuleHit[]) {
  const classPath = component.path as NodePath<t.Class>;
  for (const member of classPath.get("body").get("body")) {
    let fn: NodePath<t.Function> | null = null;
    let name: string | null = null;
    let key: t.Node | null = null;
    if (member.isClassMethod({ kind: "method", static: false }) && !member.node.computed && t.isIdentifier(member.node.key)) {
      fn = member;
      name = member.node.key.name;
      key = member.node.key;
    } else if (member.isClassProperty() && !member.node.computed && t.isIdentifier(member.node.key)) {
      const value = member.get("value");
      if (value.isArrowFunctionExpression() || value.isFunctionExpression()) {
        fn = value;
        name = member.node.key.name;
        key = member.node.key;
      }
    }
    if (!fn || !name || !key || name === "render" || !returnsJsx(fn)) continue;
    hits.push({
      message: `\`${name}()\` builds JSX outside \`render()\`. Turn it into its own component.`,
      from: key.start!,
      to: key.end!,
      line: member.node.loc!.start.line,
      endLine: member.node.loc!.end.line,
      fix: extractClassMethod(code, component, member as NodePath<t.ClassMethod | t.ClassProperty>, fn, name),
    });
  }
}

function checkFunction(component: ComponentInfo, code: string, hits: RuleHit[]) {
  for (const statement of componentBody(component)) {
    let fn: NodePath<t.Function> | null = null;
    let id: t.Identifier | null = null;
    if (statement.isFunctionDeclaration() && statement.node.id) {
      fn = statement;
      id = statement.node.id;
    } else if (statement.isVariableDeclaration() && statement.node.declarations.length === 1) {
      const declarator = statement.get("declarations")[0];
      const init = declarator.get("init");
      if (t.isIdentifier(declarator.node.id) && (init.isArrowFunctionExpression() || init.isFunctionExpression())) {
        fn = init as NodePath<t.Function>;
        id = declarator.node.id;
      }
    }
    if (!fn || !id || !returnsJsx(fn)) continue;
    hits.push({
      message: `\`${id.name}\` builds JSX inside \`${component.name}\`. Turn it into its own component.`,
      from: id.start!,
      to: id.end!,
      line: statement.node.loc!.start.line,
      endLine: statement.node.loc!.end.line,
      fix: extractInnerFunction(code, component, statement, fn, id.name),
    });
  }
}

/**
 * JSX Outside the Render Method: markup built in helper methods (renderHeader(), renderItems())
 * instead of components. It splits the UI across methods and can't be reused (ReactSniffer).
 */
export const jsxOutsideRender: Rule = {
  id: "jsx-outside-render",
  reactOnly: true,
  detect({ components, code }) {
    const hits: RuleHit[] = [];
    for (const component of components) {
      if (component.kind === "class") checkClass(component, code, hits);
      else checkFunction(component, code, hits);
    }
    return hits;
  },
};
