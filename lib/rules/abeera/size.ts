import type { NodePath } from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain } from "@/lib/detector/ast";
import { componentBody, type ComponentInfo } from "@/lib/detector/react";

/** Distinct prop names a component reads. */
export function propNames(component: ComponentInfo): string[] {
  const names = new Set<string>();

  if (component.kind === "function") {
    const fn = component.path as NodePath<t.Function>;
    const first = fn.node.params[0];
    if (t.isObjectPattern(first)) {
      for (const property of first.properties) {
        if (t.isObjectProperty(property) && !property.computed && t.isIdentifier(property.key)) names.add(property.key.name);
      }
    } else if (t.isIdentifier(first)) {
      const propsName = first.name;
      fn.traverse({
        MemberExpression(path) {
          const chain = memberChain(path.node);
          if (chain && chain.length >= 2 && chain[0] === propsName) names.add(chain[1]);
        },
        VariableDeclarator(path) {
          if (t.isObjectPattern(path.node.id) && t.isIdentifier(path.node.init, { name: propsName })) {
            for (const property of path.node.id.properties) {
              if (t.isObjectProperty(property) && t.isIdentifier(property.key)) names.add(property.key.name);
            }
          }
        },
      });
    }
  } else {
    component.path.traverse({
      MemberExpression(path) {
        const chain = memberChain(path.node);
        if (chain && chain.length >= 3 && chain[0] === "this" && chain[1] === "props") names.add(chain[2]);
      },
      VariableDeclarator(path) {
        const init = path.node.init ? memberChain(path.node.init) : null;
        if (t.isObjectPattern(path.node.id) && init?.join(".") === "this.props") {
          for (const property of path.node.id.properties) {
            if (t.isObjectProperty(property) && t.isIdentifier(property.key)) names.add(property.key.name);
          }
        }
      },
    });
  }
  return [...names];
}

/** Methods (class components) or handler functions declared in the body (function components). */
export function methodCount(component: ComponentInfo): number {
  if (component.kind === "class") {
    const body = (component.path.node as t.Class).body.body;
    return body.filter((member) => {
      if (t.isClassMethod(member)) return member.kind === "method" && !t.isIdentifier(member.key, { name: "render" });
      return t.isClassProperty(member) && (t.isArrowFunctionExpression(member.value) || t.isFunctionExpression(member.value));
    }).length;
  }
  return componentBody(component).filter((statement) => {
    if (statement.isFunctionDeclaration()) return true;
    if (!statement.isVariableDeclaration()) return false;
    return statement.node.declarations.some(
      (declarator) => t.isArrowFunctionExpression(declarator.init) || t.isFunctionExpression(declarator.init),
    );
  }).length;
}

export function lineCount(component: ComponentInfo) {
  return component.endLine - component.startLine + 1;
}
