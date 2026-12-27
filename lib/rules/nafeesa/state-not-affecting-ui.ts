import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { mentions, unwrap, valueKind } from "@/lib/detector/ast";
import { functionComponents, readsComeFirst, runsLater, setterCalls, stateVariables, type SetterCall, type StateVariable } from "@/lib/detector/state";
import type { Rule, RuleHit } from "@/lib/detector/types";

export type HiddenState = { state: StateVariable; reads: NodePath[]; writes: SetterCall[] };

/** `setCount((count) => count + 1)`: the value and its parameter, when it's that simple. */
export function updater(argument: t.Expression): { param: t.Identifier; body: t.Expression } | null {
  const fn = unwrap(argument);
  if (!t.isArrowFunctionExpression(fn) || fn.async || fn.params.length !== 1 || !t.isIdentifier(fn.params[0]) || t.isBlockStatement(fn.body)) return null;
  return { param: fn.params[0], body: fn.body };
}

/**
 * State That Does Not Affect the UI (Khalili et al.): state that no render ever reads. Changing it
 * still renders the component again, with the same result.
 */
export const stateNotAffectingUi: Rule<HiddenState> = {
  id: "state-not-affecting-ui",
  reactOnly: true,
  detect({ components }) {
    const hits: RuleHit<HiddenState>[] = [];
    for (const component of functionComponents(components)) {
      for (const state of stateVariables(component)) {
        const reads = state.value.referencePaths;
        // useRef has no lazy initial value, and a value that's never read may be there to force a render.
        if (reads.length === 0 || valueKind(state.initial) === "function") continue;
        if (!reads.every((path) => runsLater(path, component, true))) continue;
        const writes = setterCalls(state, (path) => runsLater(path, component, true));
        const name = state.value.identifier.name;
        const isPlain = (argument: t.Expression) => {
          const update = updater(argument);
          return update ? !mentions(update.body, new Set([name])) || update.param.name === name : valueKind(argument) !== "function";
        };
        if (!writes?.every(({ argument }) => isPlain(argument))) continue;
        if (!readsComeFirst(state, reads, writes.map(({ call }) => call))) continue;

        hits.push({
          message: `\`${name}\` is never used to draw anything, so changing it renders the component again for nothing. A ref keeps the value without a render.`,
          from: state.declarator.node.id.start!,
          to: state.declarator.node.id.end!,
          target: { state, reads, writes },
        });
      }
    }
    return hits;
  },
};
