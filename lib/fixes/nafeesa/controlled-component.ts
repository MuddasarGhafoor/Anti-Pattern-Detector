import * as t from "@babel/types";
import { hasTypes, staticString, uniqueName } from "@/lib/detector/ast";
import { outerRange, removalRange, source } from "@/lib/detector/edits";
import { reactAccess } from "@/lib/detector/imports";
import { comesAfterAwait } from "@/lib/detector/state";
import { refAssignment, refRead } from "@/lib/fixes/nafeesa/state-not-affecting-ui";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import type { ControlledField } from "@/lib/rules/nafeesa/controlled-component";

const elementTypes: Record<string, string> = { input: "HTMLInputElement", textarea: "HTMLTextAreaElement", select: "HTMLSelectElement" };

/** Lets the field keep its own value (an uncontrolled field) and reads it through a ref. */
export const fixControlledComponent: Fixer<ControlledField> = (target, { code, ast }) => {
  const { state, property, element, valueAttribute, onChange, reads, writes } = target;
  const typed = hasTypes(ast);
  const name = uniqueName(`${state.value.identifier.name}Ref`, code);
  const react = reactAccess(ast, code, ["useRef"]);
  const tag = (element.node.name as t.JSXIdentifier).name;
  const useRef = `${react.local("useRef")}${typed ? `<${elementTypes[tag]}>` : ""}(null)`;
  const current = `${name}.current${typed ? "!" : ""}.${property}`;

  // value={name} → ref={nameRef}, with the initial value as defaultValue when there is one.
  const { initial } = state;
  const text = staticString(initial);
  const isEmpty = text === "" ? tag !== "select" : t.isBooleanLiteral(initial, { value: false });
  const initialName = property === "value" ? "defaultValue" : "defaultChecked";
  const value = text !== null && !/["{}\\\n&]/.test(text) ? `"${text}"` : `{${source(code, initial!)}}`;
  const attributes = `ref={${name}}${isEmpty ? "" : ` ${initialName}=${value}`}`;

  const edits: TextEdit[] = [
    ...react.edits,
    { from: state.declarator.node.start!, to: state.declarator.node.end!, insert: `${name} = ${useRef}` },
    { from: valueAttribute.start!, to: valueAttribute.end!, insert: attributes },
    ...reads.map((path) => refRead(path, current)),
    // After an await the form can be off the screen: then there's no field to change.
    ...writes.map((write) => refAssignment(code, write, current, comesAfterAwait(write.call) ? `if (${name}.current) ` : "")),
  ];

  // The onChange handler only stored the text: it can go, or lose that one line.
  const { attribute, handler, call, declaration } = onChange;
  const { body } = handler.node;
  const isAll = !t.isBlockStatement(body) || body.body.length === 1;
  if (isAll) {
    const list = element.node.attributes;
    const index = list.indexOf(attribute);
    edits.push({ from: (index > 0 ? list[index - 1] : element.node.name).end!, to: attribute.end!, insert: "" });
    if (declaration) edits.push({ ...removalRange(code, declaration.start!, declaration.end!), insert: "" });
  } else {
    const statement = call.parentPath.node;
    edits.push({ ...removalRange(code, statement.start!, statement.end!), insert: "" });
    const [event] = handler.node.params as t.Identifier[];
    const uses = handler.scope.getOwnBinding(event.name)?.referencePaths ?? [];
    if (uses.length === 1 && handler.node.params.length === 1) {
      const isBare = handler.isArrowFunctionExpression() && !/\($/.test(code.slice(0, event.start!).trimEnd());
      edits.push({ ...outerRange(code, event), insert: isBare ? "()" : "" });
    }
  }
  return { label: "Read the field with a ref", edits };
};
