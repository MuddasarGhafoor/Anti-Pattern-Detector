import { reactAccess } from "@/lib/detector/imports";
import { memoEdits } from "@/lib/detector/memo";
import type { Fixer } from "@/lib/detector/types";
import type { MemoTarget } from "@/lib/rules/nafeesa/propless-child-component";

/** Wraps the child component in memo(). */
export const fixProplessChildComponent: Fixer<MemoTarget> = ({ child }, { ast, code }) => {
  const react = reactAccess(ast, code, ["memo"]);
  return { label: `Wrap ${child.name} in memo`, edits: [...react.edits, ...memoEdits(code, child, react.local("memo"))] };
};
