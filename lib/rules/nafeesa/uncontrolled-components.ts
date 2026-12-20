import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { capitalize, isHookCall, memberChain, uniqueName } from "@/lib/detector/ast";
import { indentAt, lineStartOf, source } from "@/lib/detector/edits";
import type { ComponentInfo } from "@/lib/detector/react";
import { hookAccess } from "@/lib/detector/react-edits";
import type { Fix, Rule, RuleHit, TextEdit } from "@/lib/detector/types";

const formTags = new Set(["input", "textarea", "select"]);
// These input types aren't meant to hold typed values (and file inputs can't be controlled).
const skippedTypes = new Set(["file", "submit", "button", "reset", "hidden", "image", "radio"]);

function attributes(element: t.JSXOpeningElement) {
  const map = new Map<string, t.JSXAttribute>();
  for (const attribute of element.attributes) {
    if (t.isJSXAttribute(attribute) && t.isJSXIdentifier(attribute.name)) map.set(attribute.name.name, attribute);
  }
  return map;
}

function stringValue(attribute: t.JSXAttribute | undefined) {
  if (!attribute) return null;
  if (t.isStringLiteral(attribute.value)) return attribute.value.value;
  if (t.isJSXExpressionContainer(attribute.value) && t.isStringLiteral(attribute.value.expression)) {
    return attribute.value.expression.value;
  }
  return null;
}

/** JavaScript source for an attribute's value (`"Ali"` or the expression inside `{...}`). */
function valueSource(code: string, attribute: t.JSXAttribute): string | null {
  const value = attribute.value;
  if (t.isStringLiteral(value)) return JSON.stringify(value.value);
  if (t.isJSXExpressionContainer(value) && !t.isJSXEmptyExpression(value.expression)) return source(code, value.expression);
  return null;
}

/** Range that removes an attribute together with the space before it. */
function attributeRemoval(code: string, attribute: t.JSXAttribute): TextEdit {
  let from = attribute.start!;
  while (from > 0 && /[ \t]/.test(code[from - 1])) from--;
  if (code[from - 1] === "\n") from = attribute.start!;
  return { from, to: attribute.end!, insert: "" };
}

function toCamel(value: string) {
  const words = value.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (!words.length) return "";
  return words.map((word, index) => (index === 0 ? word.charAt(0).toLowerCase() + word.slice(1) : capitalize(word))).join("");
}

function controlledFix(
  code: string,
  ast: t.File,
  element: NodePath<t.JSXOpeningElement>,
  component: ComponentInfo | undefined,
): Fix | undefined {
  if (!component || component.kind !== "function") return undefined;
  const fn = component.path as NodePath<t.Function>;
  if (element.getFunctionParent()?.node !== fn.node) return undefined;
  const body = fn.get("body");
  if (!body.isBlockStatement() || body.node.body.length === 0) return undefined;

  const attrs = attributes(element.node);
  if (attrs.has("onChange")) return undefined;
  const checkbox = stringValue(attrs.get("type")) === "checkbox";
  const valueProp = checkbox ? "checked" : "value";
  const read = checkbox ? "event.target.checked" : "event.target.value";
  const defaultAttr = attrs.get(checkbox ? "defaultChecked" : "defaultValue");
  const refAttr = attrs.get("ref");

  const edits: TextEdit[] = [];
  let base = "";
  let refDeclaration: NodePath<t.VariableDeclaration> | null = null;
  let keepRef = false;
  const refUses: { path: NodePath; write: t.Expression | null }[] = [];

  if (refAttr) {
    const expression = t.isJSXExpressionContainer(refAttr.value) ? refAttr.value.expression : null;
    if (!t.isIdentifier(expression)) return undefined;
    const binding = element.scope.getBinding(expression.name);
    if (!binding || !binding.path.isVariableDeclarator() || !isHookCall(binding.path.node.init, "useRef")) return undefined;
    const declaration = binding.path.parentPath;
    if (!declaration?.isVariableDeclaration() || declaration.node.declarations.length !== 1) return undefined;
    refDeclaration = declaration;

    for (const reference of binding.referencePaths) {
      if (reference.parentPath?.isJSXExpressionContainer() && reference.parentPath.parentPath?.node === refAttr) continue;
      // ref.current.value (read) or ref.current.value = x (write)
      const current = reference.parentPath;
      const value = current?.parentPath;
      const chain = value ? memberChain(value.node) : null;
      if (chain && chain.length === 3 && chain[1] === "current" && chain[2] === valueProp) {
        const assignment = value!.parentPath;
        if (assignment?.isAssignmentExpression({ operator: "=" }) && value!.key === "left") {
          refUses.push({ path: assignment, write: assignment.node.right });
        } else {
          refUses.push({ path: value!, write: null });
        }
      } else {
        keepRef = true;
      }
    }
    base = toCamel(expression.name.replace(/(Input)?(Ref|El|Element|Node)$/i, ""));
  }

  if (!base) base = toCamel(stringValue(attrs.get("name")) ?? stringValue(attrs.get("id")) ?? "");
  if (!base || base === valueProp) base = checkbox ? "isChecked" : "inputValue";
  // `email` is often taken by a variable that read the ref; `emailValue` reads better than `email2`.
  let state = uniqueName(base, code);
  if (state !== base && !checkbox && !base.endsWith("Value")) state = uniqueName(`${base}Value`, code);
  const setter = uniqueName(`set${capitalize(state)}`, code);
  const initial = defaultAttr ? valueSource(code, defaultAttr) : checkbox ? "false" : '""';
  if (initial === null) return undefined;

  const hook = hookAccess(ast, code, "useState");
  edits.push(...hook.edits);
  const declaration = `const [${state}, ${setter}] = ${hook.callee}(${initial});`;
  const controlled = `${valueProp}={${state}} onChange={(event) => ${setter}(${read})}`;

  if (refDeclaration && !keepRef) {
    edits.push({ from: refDeclaration.node.start!, to: refDeclaration.node.end!, insert: declaration });
  } else if (refDeclaration) {
    const indent = indentAt(code, refDeclaration.node.start!);
    edits.push({ from: refDeclaration.node.end!, to: refDeclaration.node.end!, insert: `\n${indent}${declaration}` });
  } else {
    const first = body.node.body[0];
    const indent = indentAt(code, first.start!);
    const at = lineStartOf(code, first.start!);
    edits.push({ from: at, to: at, insert: `${indent}${declaration}\n` });
  }

  if (refAttr && !keepRef) {
    edits.push({ from: refAttr.start!, to: refAttr.end!, insert: controlled });
  } else if (refAttr) {
    edits.push({ from: refAttr.end!, to: refAttr.end!, insert: ` ${controlled}` });
  }
  if (defaultAttr) {
    edits.push(refAttr ? attributeRemoval(code, defaultAttr) : { from: defaultAttr.start!, to: defaultAttr.end!, insert: controlled });
  }
  if (!refAttr && !defaultAttr) return undefined;

  for (const use of refUses) {
    edits.push({
      from: use.path.node.start!,
      to: use.path.node.end!,
      insert: use.write ? `${setter}(${source(code, use.write)})` : state,
    });
  }
  return { label: "Make it controlled", edits };
}

/**
 * Uncontrolled Components: form fields whose value lives in the DOM (read through refs or
 * set once with defaultValue) instead of in React state (ReactSniffer).
 */
export const uncontrolledComponents: Rule = {
  id: "uncontrolled-components",
  reactOnly: true,
  detect({ ast, code, components }) {
    const hits: RuleHit[] = [];

    traverse(ast, {
      JSXOpeningElement(path) {
        const name = path.node.name;
        if (!t.isJSXIdentifier(name) || !formTags.has(name.name)) return;
        const attrs = attributes(path.node);
        const type = stringValue(attrs.get("type"));
        if (type && skippedTypes.has(type)) return;
        const hasValue = attrs.has("value") || attrs.has("checked");
        const hasRef = attrs.has("ref");
        const hasDefault = attrs.has("defaultValue") || attrs.has("defaultChecked");
        if (hasValue || (!hasRef && !hasDefault)) return;

        const owner = components
          .filter((component) => path.isDescendant(component.path))
          .sort((a, b) => b.path.node.start! - a.path.node.start!)[0];
        hits.push({
          message: hasRef
            ? `This \`<${name.name}>\` keeps its value in the DOM and is read through a ref. Hold the value in state instead.`
            : `This \`<${name.name}>\` only sets a default value, so React doesn't control what it holds.`,
          from: path.node.start!,
          to: path.node.end!,
          fix: controlledFix(code, ast, path, owner),
        });
      },
    });
    return hits;
  },
};
