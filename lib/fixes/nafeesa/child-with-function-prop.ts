import { capitalize, uniqueName } from "@/lib/detector/ast";
import { indentAt, reindent, source } from "@/lib/detector/edits";
import { reactAccess } from "@/lib/detector/imports";
import { attributeName, callbackEdits, memoEdits } from "@/lib/detector/memo";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import type { FunctionProp } from "@/lib/rules/nafeesa/child-with-function-prop";

/** Keeps the function the same between renders with useCallback(), and wraps the child in memo(). */
export const fixChildWithFunctionProp: Fixer<FunctionProp> = ({ child, plan, inline }, { ast, code }) => {
  const needsCallback = plan.wrap.length > 0 || inline !== null;
  const names = [...(child ? ["memo"] : []), ...(needsCallback ? ["useCallback"] : [])];
  const react = reactAccess(ast, code, names);
  const useCallback = react.local("useCallback");

  const edits: TextEdit[] = [...react.edits, ...callbackEdits(code, plan, useCallback)];
  if (child) edits.push(...memoEdits(code, child, react.local("memo")));
  if (inline) {
    const { fn, attribute, deps, before } = inline;
    const prop = attributeName(attribute);
    const name = uniqueName(/^on[A-Z]/.test(prop) ? `handle${prop.slice(2)}` : `handle${capitalize(prop)}`, code);
    const indent = indentAt(code, before.start!);
    const text = reindent(source(code, fn.node), indentAt(code, fn.node.start!), indent);
    edits.push(
      { from: before.start!, to: before.start!, insert: `const ${name} = ${useCallback}(${text}, [${deps.join(", ")}]);\n\n${indent}` },
      { from: fn.node.start!, to: fn.node.end!, insert: name },
    );
  }

  const label = !needsCallback ? `Wrap ${child?.name} in memo` : child ? "Add useCallback and memo" : "Add useCallback";
  return { label, edits };
};
