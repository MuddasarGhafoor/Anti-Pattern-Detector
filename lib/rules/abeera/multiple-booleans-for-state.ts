import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { isHookCall, uniqueName, unwrap } from "@/lib/detector/ast";
import { removeNode, source } from "@/lib/detector/edits";
import { componentBody, type ComponentInfo } from "@/lib/detector/react";
import type { Fix, Rule, RuleHit, TextEdit } from "@/lib/detector/types";

type BooleanState = {
  statement: NodePath<t.VariableDeclaration>;
  call: t.CallExpression;
  name: string;
  setter: string | null;
  initial: boolean | null;
};

function isBooleanState(call: t.CallExpression) {
  const argument = call.arguments[0];
  const typed = call.typeArguments?.params[0];
  if (t.isTSBooleanKeyword(typed)) return true;
  if (!argument) return false;
  const value = unwrap(argument);
  return t.isBooleanLiteral(value) || t.isUnaryExpression(value, { operator: "!" });
}

function booleanStates(component: ComponentInfo): BooleanState[] {
  const states: BooleanState[] = [];
  for (const statement of componentBody(component)) {
    if (!statement.isVariableDeclaration() || statement.node.declarations.length !== 1) continue;
    const declarator = statement.node.declarations[0];
    if (!t.isArrayPattern(declarator.id) || !isHookCall(declarator.init, "useState")) continue;
    const call = unwrap(declarator.init!) as t.CallExpression;
    if (!isBooleanState(call)) continue;
    const [value, setter] = declarator.id.elements;
    if (!t.isIdentifier(value)) continue;
    const argument = call.arguments[0] ? unwrap(call.arguments[0]) : null;
    states.push({
      statement: statement as NodePath<t.VariableDeclaration>,
      call,
      name: value.name,
      setter: t.isIdentifier(setter) ? setter.name : null,
      initial: t.isBooleanLiteral(argument) ? argument.value : null,
    });
  }
  return states;
}

/** isLoading → "loading", hasError → "error", showModal → "modal". */
function statusValue(name: string) {
  const stripped = name.replace(/^(is|has|show|should|did|was)(?=[A-Z])/, "");
  return stripped.charAt(0).toLowerCase() + stripped.slice(1);
}

/** Whether a reference needs parentheses around `status === "x"`. */
function needsParens(path: NodePath) {
  const parent = path.parentPath;
  if (!parent) return false;
  return (
    parent.isUnaryExpression() ||
    parent.isBinaryExpression() ||
    (parent.isMemberExpression() && path.key === "object") ||
    (parent.isCallExpression() && path.key === "callee")
  );
}

/**
 * Replaces the booleans with one status string. Only offered when the states are used in a
 * simple way (read as values, set with true/false or a condition).
 */
function statusFix(code: string, component: ComponentInfo, states: BooleanState[], typescript: boolean): Fix | undefined {
  if (states.some((state) => !state.setter || state.initial === null)) return undefined;
  if (states.filter((state) => state.initial).length > 1) return undefined;
  const values = states.map((state) => statusValue(state.name));
  if (new Set(values).size !== values.length || values.includes("idle")) return undefined;

  const scope = states[0].statement.scope;
  const status = uniqueName("status", code);
  const setStatus = uniqueName("setStatus", code);
  const initial = states.find((state) => state.initial);
  const initialValue = initial ? statusValue(initial.name) : "idle";
  const edits: TextEdit[] = [];

  // `setIsLoading(false); setIsDone(true);` → only `setStatus("done")` matters.
  const setters = new Set(states.map((state) => state.setter!));
  const nextToSetTrue = (statement: NodePath) => {
    if (!statement.isExpressionStatement() || !statement.inList || typeof statement.key !== "number") return false;
    return [statement.key - 1, statement.key + 1].some((key) => {
      const sibling = statement.getSibling(key);
      if (!sibling.node || !sibling.isExpressionStatement()) return false;
      const expression = sibling.node.expression;
      return (
        t.isCallExpression(expression) &&
        t.isIdentifier(expression.callee) &&
        setters.has(expression.callee.name) &&
        expression.arguments.length === 1 &&
        t.isBooleanLiteral(expression.arguments[0], { value: true })
      );
    });
  };

  for (const [index, state] of states.entries()) {
    const value = values[index];
    const stateBinding = scope.getBinding(state.name);
    const setterBinding = scope.getBinding(state.setter!);
    if (!stateBinding || !setterBinding || stateBinding.constantViolations.length || setterBinding.constantViolations.length) {
      return undefined;
    }

    for (const reference of stateBinding.referencePaths) {
      if (reference.parentPath?.isObjectProperty({ shorthand: true })) return undefined;
      const check = `${status} === "${value}"`;
      edits.push({ from: reference.node.start!, to: reference.node.end!, insert: needsParens(reference) ? `(${check})` : check });
    }

    for (const reference of setterBinding.referencePaths) {
      const call = reference.parentPath;
      if (!call?.isCallExpression() || reference.key !== "callee" || call.node.arguments.length !== 1) return undefined;
      const argument = call.node.arguments[0];
      if (t.isBooleanLiteral(argument, { value: false }) && nextToSetTrue(call.parentPath)) {
        edits.push(removeNode(code, call.parentPath.node));
        continue;
      }
      // Turning a flag off only resets the status if that flag was the current one.
      const off = `(current) => (current === "${value}" ? "idle" : current)`;
      let next: string;
      if (t.isBooleanLiteral(argument)) next = argument.value ? `"${value}"` : off;
      else if (t.isExpression(argument) && !t.isArrowFunctionExpression(argument) && !t.isFunctionExpression(argument)) {
        next = `(current) => (${source(code, argument)} ? "${value}" : current === "${value}" ? "idle" : current)`;
      } else return undefined;
      edits.push({ from: call.node.start!, to: call.node.end!, insert: `${setStatus}(${next})` });
    }
  }

  const callee = source(code, states[0].call.callee);
  const type = typescript ? `<${["idle", ...values].map((value) => `"${value}"`).join(" | ")}>` : "";
  edits.push({
    from: states[0].statement.node.start!,
    to: states[0].statement.node.end!,
    insert: `const [${status}, ${setStatus}] = ${callee}${type}("${initialValue}");`,
  });
  for (const state of states.slice(1)) edits.push(removeNode(code, state.statement.node));

  return {
    label: "Use one status value",
    edits,
    caution: `Assumes only one of ${states.map((state) => state.name).join(", ")} is true at a time.`,
  };
}

function classBooleans(component: ComponentInfo): string[] {
  const names: string[] = [];
  const classNode = component.path.node as t.Class;
  const collect = (object: t.ObjectExpression) => {
    for (const property of object.properties) {
      if (t.isObjectProperty(property) && t.isIdentifier(property.key) && t.isBooleanLiteral(property.value)) {
        names.push(property.key.name);
      }
    }
  };
  for (const member of classNode.body.body) {
    if (t.isClassProperty(member) && t.isIdentifier(member.key, { name: "state" }) && t.isObjectExpression(member.value)) {
      collect(member.value);
    }
    if (t.isClassMethod(member) && member.kind === "constructor") {
      for (const statement of member.body.body) {
        if (
          t.isExpressionStatement(statement) &&
          t.isAssignmentExpression(statement.expression) &&
          t.isMemberExpression(statement.expression.left) &&
          t.isIdentifier(statement.expression.left.property, { name: "state" }) &&
          t.isObjectExpression(statement.expression.right)
        ) {
          collect(statement.expression.right);
        }
      }
    }
  }
  return names;
}

/**
 * Multiple Booleans for State: several boolean flags (isLoading, isError, isSuccess) that
 * together describe one state. They can contradict each other; one status value can't.
 */
export const multipleBooleansForState: Rule = {
  id: "multiple-booleans-for-state",
  reactOnly: true,
  detect({ components, code, settings, language }) {
    const hits: RuleHit[] = [];
    const limit = settings.maxBooleanStates;

    for (const component of components) {
      if (component.kind === "function") {
        const states = booleanStates(component);
        if (states.length <= limit) continue;
        hits.push({
          message: `\`${component.name}\` tracks its state with ${states.length} booleans (${states.map((state) => state.name).join(", ")}). Use one status value instead.`,
          from: states[0].statement.node.start!,
          to: states.at(-1)!.statement.node.end!,
          fix: statusFix(code, component, states, language === "typescript" && states.some((state) => state.call.typeArguments)),
        });
      } else {
        const names = classBooleans(component);
        if (names.length <= limit) continue;
        hits.push({
          message: `\`${component.name}\` keeps ${names.length} booleans in state (${names.join(", ")}). Use one status value instead.`,
          from: component.nameNode.start!,
          to: component.nameNode.end!,
        });
      }
    }
    return hits;
  },
};
