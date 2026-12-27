import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";

/** Strips wrappers that don't change a value: parentheses and TypeScript-only syntax. */
export function unwrap(node: t.Node): t.Node {
  let current = node;
  while (
    t.isTSAsExpression(current) ||
    t.isTSSatisfiesExpression(current) ||
    t.isTSNonNullExpression(current) ||
    t.isTSTypeAssertion(current) ||
    t.isParenthesizedExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

/** Skips nested regular functions and classes (they have their own `this`), but not arrows. */
const thisBoundary = {
  Function(path: NodePath<t.Function>) {
    if (!path.isArrowFunctionExpression()) path.skip();
  },
  Class(path: NodePath<t.Class>) {
    path.skip();
  },
};

/** Whether a function's body reads `this` (or `super`), ignoring nested regular functions. */
export function usesThis(fn: NodePath<t.Function>): boolean {
  let found = false;
  fn.get("body").traverse({
    ...thisBoundary,
    ThisExpression(path) {
      found = true;
      path.stop();
    },
    Super(path) {
      found = true;
      path.stop();
    },
  });
  return found;
}

/** Whether a function reads `arguments` or `new.target` (arrow functions can't replace those). */
export function usesArgumentsOrNewTarget(fn: NodePath<t.Function>): boolean {
  let found = false;
  fn.get("body").traverse({
    ...thisBoundary,
    Identifier(path) {
      if (path.node.name === "arguments" && path.isReferencedIdentifier() && !path.scope.hasBinding("arguments", { noGlobals: true })) {
        found = true;
        path.stop();
      }
    },
    MetaProperty(path) {
      if (path.node.meta.name === "new") {
        found = true;
        path.stop();
      }
    },
  });
  return found;
}

export function containsJsx(path: NodePath): boolean {
  if (t.isJSXElement(path.node) || t.isJSXFragment(path.node)) return true;
  let found = false;
  path.traverse({
    "JSXElement|JSXFragment"(inner) {
      found = true;
      inner.stop();
    },
  });
  return found;
}

/** Whether an expression evaluates to JSX (directly, or through a condition). */
export function isJsxValue(node: t.Node | null | undefined): boolean {
  if (!node) return false;
  const value = unwrap(node);
  if (t.isJSXElement(value) || t.isJSXFragment(value)) return true;
  if (t.isConditionalExpression(value)) return isJsxValue(value.consequent) || isJsxValue(value.alternate);
  if (t.isLogicalExpression(value)) return isJsxValue(value.left) || isJsxValue(value.right);
  if (t.isSequenceExpression(value)) return isJsxValue(value.expressions.at(-1));
  return false;
}

/** Whether a function returns JSX from its own body (nested callbacks don't count). */
export function returnsJsx(fn: NodePath<t.Function>): boolean {
  const body = fn.node.body;
  if (!t.isBlockStatement(body)) return isJsxValue(body);
  let found = false;
  fn.get("body").traverse({
    Function(path) {
      path.skip();
    },
    ReturnStatement(path) {
      if (isJsxValue(path.node.argument)) {
        found = true;
        path.stop();
      }
    },
  });
  return found;
}

/** `this.props.name` → ["this", "props", "name"]; null for computed or call chains. */
export function memberChain(node: t.Node): string[] | null {
  const value = unwrap(node);
  if (t.isIdentifier(value)) return [value.name];
  if (t.isThisExpression(value)) return ["this"];
  if ((t.isMemberExpression(value) || t.isOptionalMemberExpression(value)) && !value.computed && t.isIdentifier(value.property)) {
    const object = memberChain(value.object);
    return object ? [...object, value.property.name] : null;
  }
  return null;
}

/** Name of a callee such as `useState` or `React.useState` (returns the last part). */
export function calleeName(node: t.Node): string | null {
  const chain = memberChain(node);
  return chain ? chain[chain.length - 1] : null;
}

export function isHookCall(node: t.Node | null | undefined, hook: string): node is t.CallExpression {
  if (!node) return false;
  const value = unwrap(node);
  if (!t.isCallExpression(value)) return false;
  const chain = memberChain(value.callee);
  if (!chain) return false;
  return (chain.length === 1 && chain[0] === hook) || (chain.length === 2 && chain[0] === "React" && chain[1] === hook);
}

export type ValueKind =
  | "string"
  | "number"
  | "bigint"
  | "boolean"
  | "null"
  | "undefined"
  | "array"
  | "object"
  | "function"
  | "regexp"
  | "jsx"
  | "class";

/** A best guess at what kind of value an expression produces (null when we can't tell). */
export function valueKind(node: t.Node | null | undefined): ValueKind | null {
  if (!node) return null;
  const value = unwrap(node);
  switch (value.type) {
    case "StringLiteral":
    case "TemplateLiteral":
      return "string";
    case "NumericLiteral":
      return "number";
    case "BigIntLiteral":
      return "bigint";
    case "BooleanLiteral":
      return "boolean";
    case "NullLiteral":
      return "null";
    case "RegExpLiteral":
      return "regexp";
    case "ArrayExpression":
      return "array";
    case "ObjectExpression":
      return "object";
    case "ArrowFunctionExpression":
    case "FunctionExpression":
      return "function";
    case "ClassExpression":
      return "class";
    case "JSXElement":
    case "JSXFragment":
      return "jsx";
    case "Identifier":
      return value.name === "undefined" ? "undefined" : null;
    case "UnaryExpression":
      if (value.operator === "!") return "boolean";
      if (value.operator === "typeof") return "string";
      if (value.operator === "void") return "undefined";
      if (value.operator === "-" || value.operator === "+" || value.operator === "~") return "number";
      return null;
    case "BinaryExpression": {
      const { operator } = value;
      if (["==", "!=", "===", "!==", "<", ">", "<=", ">=", "instanceof", "in"].includes(operator)) return "boolean";
      if (["-", "*", "/", "%", "**", "|", "&", "^", "<<", ">>", ">>>"].includes(operator)) return "number";
      if (operator === "+") {
        const left = valueKind(value.left);
        const right = valueKind(value.right);
        if (left === "string" || right === "string") return "string";
        if (left === "number" && right === "number") return "number";
      }
      return null;
    }
    case "CallExpression": {
      const name = calleeName(value.callee);
      if (name === "String" || name === "toString" || name === "toFixed" || name === "join" || name === "trim") return "string";
      if (name === "Number" || name === "parseInt" || name === "parseFloat") return "number";
      if (name === "Boolean") return "boolean";
      return null;
    }
    default:
      return null;
  }
}

/** Whether the identifier sits in a TypeScript type (e.g. `let a: Foo`), not in running code. */
export function isTypePosition(path: NodePath): boolean {
  let current: NodePath = path;
  while (current.parentPath) {
    const parent = current.parentPath;
    const type = parent.node.type;
    if (
      (type === "TSAsExpression" ||
        type === "TSSatisfiesExpression" ||
        type === "TSNonNullExpression" ||
        type === "TSTypeAssertion" ||
        type === "TSInstantiationExpression") &&
      current.key === "expression"
    ) {
      return false;
    }
    if (type.startsWith("TS")) return true;
    if (parent.isStatement() || parent.isExpression() || parent.isProgram()) return false;
    current = parent;
  }
  return false;
}

export function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Code without plain string literals and comments, so names inside them don't count as taken. */
function codeWithoutStrings(code: string) {
  return code.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, " ");
}

/** A name that isn't used anywhere in the code yet, starting from `base`. */
export function uniqueName(base: string, code: string, taken: Iterable<string> = []) {
  const used = new Set(taken);
  const plain = codeWithoutStrings(code);
  const free = (name: string) => !used.has(name) && !new RegExp(`(^|[^\\w$])${name.replace(/\$/g, "\\$")}(?![\\w$])`).test(plain);
  if (free(base)) return base;
  for (let n = 2; ; n++) {
    if (free(`${base}${n}`)) return `${base}${n}`;
  }
}

/** Arrow functions need parentheses in some places where a regular function didn't. */
export function needsParensAsArrow(path: NodePath): boolean {
  if (path.node.extra?.parenthesized) return false;
  const parent = path.parentPath;
  if (!parent) return false;
  if (parent.isCallExpression() || parent.isNewExpression()) return path.key === "callee";
  if (parent.isOptionalCallExpression()) return path.key === "callee";
  return (
    parent.isBinaryExpression() ||
    parent.isLogicalExpression() ||
    parent.isUnaryExpression() ||
    parent.isMemberExpression() ||
    parent.isOptionalMemberExpression() ||
    parent.isTaggedTemplateExpression() ||
    (parent.isConditionalExpression() && path.key === "test") ||
    parent.isUpdateExpression() ||
    parent.isAwaitExpression()
  );
}

/** Whether the code has TypeScript syntax (pasted JavaScript is read by the TypeScript parser too). */
export function hasTypes(ast: t.File): boolean {
  let found = false;
  t.traverseFast(ast, (node) => {
    if (node.type.startsWith("TS")) found = true;
  });
  return found;
}

/** Whether an identifier with one of these names appears anywhere in the node. */
export function mentions(node: t.Node | null | undefined, names: { has(name: string): boolean }): boolean {
  if (!node) return false;
  let found = false;
  t.traverseFast(node, (inner) => {
    if (t.isIdentifier(inner) && names.has(inner.name)) found = true;
  });
  return found;
}

/** An expression that reads the same however often it's written: a name, a member chain or a literal. */
export function isSimple(node: t.Node): boolean {
  const value = unwrap(node);
  return memberChain(value) !== null || (t.isLiteral(value) && !t.isTemplateLiteral(value));
}

/** The property name of a member, object key or JSX attribute, when it's written out. */
export function keyName(key: t.Node): string | null {
  if (t.isIdentifier(key)) return key.name;
  if (t.isStringLiteral(key)) return key.value;
  return null;
}

/** The text of a string literal or a template literal without `${}` parts. */
export function staticString(node: t.Node | null | undefined): string | null {
  if (!node) return null;
  const value = unwrap(node);
  if (t.isStringLiteral(value)) return value.value;
  if (t.isTemplateLiteral(value) && value.expressions.length === 0) return value.quasis[0].value.cooked ?? null;
  return null;
}

/** The value a `const` name was given, or the node itself. */
export function resolveConst(path: NodePath, node: t.Node): t.Node {
  const value = unwrap(node);
  if (!t.isIdentifier(value)) return value;
  const binding = path.scope.getBinding(value.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator() || !t.isIdentifier(binding.path.node.id)) return value;
  return binding.path.node.init ? unwrap(binding.path.node.init) : value;
}

/** Whether `name` refers to the global (not a local variable with the same name). */
export function isGlobal(path: NodePath, name: string) {
  return !path.scope.hasBinding(name, { noGlobals: true });
}
