import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { containsJsx, memberChain, returnsJsx } from "@/lib/detector/ast";


export type ComponentInfo = {
  name: string;
  kind: "class" | "function";
  path: NodePath<t.Class> | NodePath<t.Function>;
  /** What to underline for the component: its name (or the start of its declaration). */
  nameNode: t.Node;
  startLine: number;
  endLine: number;
  /** Class components: whether they extend React.Component / PureComponent directly. */
  extendsReact: boolean;
  /** Class components: the name of the class they extend, if any. */
  superClassName: string | null;
};

const reactBases = new Set(["Component", "PureComponent", "React.Component", "React.PureComponent"]);

export function superClassName(node: t.Class): string | null {
  if (!node.superClass) return null;
  const chain = memberChain(node.superClass);
  return chain ? chain.join(".") : null;
}

export function extendsReactBase(node: t.Class) {
  const name = superClassName(node);
  return name !== null && reactBases.has(name);
}

function isCapitalized(name: string | undefined | null): name is string {
  return !!name && /^[A-Z]/.test(name);
}

function hasRenderMethod(node: t.Class) {
  return node.body.body.some(
    (member) =>
      (t.isClassMethod(member) || t.isClassProperty(member)) &&
      !member.computed &&
      t.isIdentifier(member.key, { name: "render" }),
  );
}

/** Name of the variable a function or class is assigned to, looking through memo()/forwardRef(). */
function assignedName(path: NodePath): { name: string; node: t.Node } | null {
  let current: NodePath = path;
  // memo(function ...), React.forwardRef((props, ref) => ...)
  while (current.parentPath?.isCallExpression() && current.listKey === "arguments") {
    current = current.parentPath;
  }
  const parent = current.parentPath;
  if (parent?.isVariableDeclarator() && t.isIdentifier(parent.node.id)) {
    return { name: parent.node.id.name, node: parent.node.id };
  }
  if (parent?.isAssignmentExpression() && t.isIdentifier(parent.node.left)) {
    return { name: parent.node.left.name, node: parent.node.left };
  }
  return null;
}

/** Finds class and function components, the way ReactSniffer does (capitalized + JSX). */
export function findComponents(ast: t.File): ComponentInfo[] {
  const components: ComponentInfo[] = [];
  const classNames = new Set<string>();

  // First pass: names of classes that look like components, so subclasses of them count too.
  traverse(ast, {
    Class(path) {
      const node = path.node;
      if (extendsReactBase(node) || hasRenderMethod(node)) {
        const name = node.id?.name ?? assignedName(path)?.name;
        if (name) classNames.add(name);
      }
    },
  });

  traverse(ast, {
    Class(path) {
      const node = path.node;
      const parentName = superClassName(node);
      const isComponent =
        extendsReactBase(node) ||
        hasRenderMethod(node) ||
        (parentName !== null && classNames.has(parentName)) ||
        (parentName !== null && /Component$/.test(parentName) && containsJsx(path));
      if (!isComponent) return;

      const assigned = assignedName(path);
      const name = node.id?.name ?? assigned?.name ?? "AnonymousComponent";
      components.push({
        name,
        kind: "class",
        path,
        nameNode: node.id ?? assigned?.node ?? node,
        startLine: node.loc!.start.line,
        endLine: node.loc!.end.line,
        extendsReact: extendsReactBase(node),
        superClassName: parentName,
      });
    },
    Function(path) {
      if (path.isClassMethod() || path.isObjectMethod() || path.isClassPrivateMethod()) return;
      const node = path.node;

      let name: string | null = null;
      let nameNode: t.Node = node;
      if ((t.isFunctionDeclaration(node) || t.isFunctionExpression(node)) && node.id) {
        name = node.id.name;
        nameNode = node.id;
      } else {
        const assigned = assignedName(path);
        if (assigned) {
          name = assigned.name;
          nameNode = assigned.node;
        } else if (path.parentPath?.isExportDefaultDeclaration()) {
          name = "DefaultExport";
        }
      }

      if (name === "DefaultExport" ? !returnsJsx(path) : !isCapitalized(name) || !returnsJsx(path)) return;

      components.push({
        name: name!,
        kind: "function",
        path,
        nameNode,
        startLine: node.loc!.start.line,
        endLine: node.loc!.end.line,
        extendsReact: false,
        superClassName: null,
      });
    },
  });

  return components.sort((a, b) => a.path.node.start! - b.path.node.start!);
}

/** Whether the code is React code: JSX, a React import, or a class component. */
export function detectReact(ast: t.File, components: ComponentInfo[]): boolean {
  if (components.some((component) => component.kind === "class" && component.extendsReact)) return true;
  let react = false;
  traverse(ast, {
    "JSXElement|JSXFragment"(path) {
      react = true;
      path.stop();
    },
    ImportDeclaration(path) {
      if (/^(react|react-dom|react-native|preact)(\/|$)/.test(path.node.source.value)) {
        react = true;
        path.stop();
      }
    },
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      if (t.isIdentifier(callee, { name: "require" }) && t.isStringLiteral(args[0]) && /^react(-dom)?$/.test(args[0].value)) {
        react = true;
        path.stop();
      }
    },
  });
  return react;
}

/** The statements directly inside a component's body (for function components). */
export function componentBody(component: ComponentInfo): NodePath<t.Statement>[] {
  if (component.kind !== "function") return [];
  const body = (component.path as NodePath<t.Function>).get("body");
  return body.isBlockStatement() ? body.get("body") : [];
}
