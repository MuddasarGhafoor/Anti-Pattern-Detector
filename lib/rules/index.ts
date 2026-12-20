import type { Rule } from "@/lib/detector/types";
import { directDomManipulation } from "@/lib/rules/abeera/direct-dom-manipulation";
import { largeComponent } from "@/lib/rules/abeera/large-component";
import { largeFile } from "@/lib/rules/abeera/large-file";
import { multipleBooleansForState } from "@/lib/rules/abeera/multiple-booleans-for-state";
import { tooManyProps } from "@/lib/rules/abeera/too-many-props";
import { looseEquality } from "@/lib/rules/daniyal/loose-equality";
import { missingCurlyBraces } from "@/lib/rules/daniyal/missing-curly-braces";
import { undeclaredVariable } from "@/lib/rules/daniyal/undeclared-variable";
import { useBeforeDefine } from "@/lib/rules/daniyal/use-before-define";
import { useOfEval } from "@/lib/rules/daniyal/use-of-eval";
import { assignmentInCondition } from "@/lib/rules/muddasar/assignment-in-condition";
import { extraBind } from "@/lib/rules/muddasar/extra-bind";
import { lengthyLines } from "@/lib/rules/muddasar/lengthy-lines";
import { thisAssign } from "@/lib/rules/muddasar/this-assign";
import { variableReassign } from "@/lib/rules/muddasar/variable-reassign";
import { forceUpdate } from "@/lib/rules/nafeesa/force-update";
import { inheritanceInsteadOfComposition } from "@/lib/rules/nafeesa/inheritance-instead-of-composition";
import { jsxOutsideRender } from "@/lib/rules/nafeesa/jsx-outside-render";
import { propsInInitialState } from "@/lib/rules/nafeesa/props-in-initial-state";
import { uncontrolledComponents } from "@/lib/rules/nafeesa/uncontrolled-components";

/** Every rule, grouped by the team member who owns it (same order as the course list). */
export const rules: Rule[] = [
  // Muddasar Ali Ghafoor: JavaScript
  variableReassign,
  assignmentInCondition,
  thisAssign,
  extraBind,
  lengthyLines,
  // Nafeesa Mushtaq: React
  forceUpdate,
  propsInInitialState,
  uncontrolledComponents,
  jsxOutsideRender,
  inheritanceInsteadOfComposition,
  // Abeera: React
  directDomManipulation,
  tooManyProps,
  largeComponent,
  largeFile,
  multipleBooleansForState,
  // Muhammad Daniyal Aslam: JavaScript
  useOfEval,
  looseEquality,
  undeclaredVariable,
  useBeforeDefine,
  missingCurlyBraces,
];
