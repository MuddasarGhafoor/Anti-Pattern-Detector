import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { uniqueName } from "@/lib/detector/ast";
import { outerRange, sliceWithEdits, source } from "@/lib/detector/edits";
import { reactAccess } from "@/lib/detector/imports";
import type { SetterCall } from "@/lib/detector/state";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import { updater, type HiddenState } from "@/lib/rules/nafeesa/state-not-affecting-ui";

/** A read of the state, now from the ref: `{ name }` becomes `{ name: nameRef.current }`. */
export function refRead(path: NodePath, current: string): TextEdit {
  const { node } = path;
  const shorthand = path.parentPath?.isObjectProperty({ shorthand: true });
  return { from: node.start!, to: node.end!, insert: shorthand ? `${(node as t.Identifier).name}: ${current}` : current };
}

/** `setName(value)` → `nameRef.current = value`. */
export function refAssignment(code: string, { call, argument }: SetterCall, current: string, guard = ""): TextEdit {
  const { node } = call;
  const update = updater(argument);
  let value = source(code, argument);
  if (update) {
    const uses: TextEdit[] = [];
    t.traverseFast(update.body, (inner) => {
      if (t.isIdentifier(inner, { name: update.param.name })) uses.push({ from: inner.start!, to: inner.end!, insert: current });
    });
    value = sliceWithEdits(code, update.body.start!, update.body.end!, uses);
  }
  const assignment = `${guard}${current} = ${value}`;
  // `() => setName("")` would return the value: give it a body.
  if (call.parentPath.isArrowFunctionExpression()) return { ...outerRange(code, node), insert: `{ ${assignment}; }` };
  return { from: node.start!, to: node.end!, insert: assignment };
}

/** Keeps the value in a ref instead of state. */
export const fixStateNotAffectingUi: Fixer<HiddenState> = ({ state, reads, writes }, { code, ast }) => {
  const name = uniqueName(`${state.value.identifier.name}Ref`, code);
  const react = reactAccess(ast, code, ["useRef"]);
  const { id } = state.declarator.node;
  // Reads inside `setCount(count + 1)` are part of that call's text.
  const current = `${name}.current`;
  const inWrite = (path: NodePath) => writes.find(({ argument }) => path.node.start! >= argument.start! && path.node.end! <= argument.end!);

  const edits: TextEdit[] = [
    ...react.edits,
    { from: id.start!, to: id.end!, insert: name },
    { from: state.call.callee.start!, to: state.call.callee.end!, insert: react.local("useRef") },
    ...reads.filter((path) => !inWrite(path)).map((path) => refRead(path, current)),
  ];
  for (const write of writes) {
    const inside = reads.filter((path) => inWrite(path) === write).map((path) => refRead(path, current));
    if (inside.length === 0) {
      edits.push(refAssignment(code, write, current));
      continue;
    }
    const { argument, call } = write;
    const assignment = `${current} = ${sliceWithEdits(code, argument.start!, argument.end!, inside)}`;
    const isBody = call.parentPath.isArrowFunctionExpression();
    edits.push({ ...outerRange(code, call.node), insert: isBody ? `{ ${assignment}; }` : assignment });
  }
  return { label: "Use a ref instead of state", edits };
};
