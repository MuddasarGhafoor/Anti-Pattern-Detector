import type { Fixer } from "@/lib/detector/types";
import type { AwaitedReturn } from "@/lib/rules/muddasar/async-function-awaited-return";

/** Removes the `await`, so the promise is returned as it is. */
export const fixAsyncFunctionAwaitedReturn: Fixer<AwaitedReturn> = ({ expression }, { code }) => {
  const keyword = /^await\s*/.exec(code.slice(expression.start!))![0];
  return { label: "Remove await", edits: [{ from: expression.start!, to: expression.start! + keyword.length, insert: "" }] };
};
