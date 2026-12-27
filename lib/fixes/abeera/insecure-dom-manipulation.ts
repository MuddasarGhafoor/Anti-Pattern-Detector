import * as t from "@babel/types";
import { hasTypes } from "@/lib/detector/ast";
import { source } from "@/lib/detector/edits";
import { newImport } from "@/lib/detector/imports";
import type { Fix, Fixer, TextEdit } from "@/lib/detector/types";
import type { HtmlSink } from "@/lib/rules/abeera/insecure-dom-manipulation";

const helper = (typed: boolean) => `

/** Makes text safe to put inside HTML. */
function escapeHtml(${typed ? "value: unknown" : "value"}) {
  return String(value).replace(/[&<>"']/g, (char) => \`&#\${char.charCodeAt(0)};\`);
}`;

/** Shows plain values as text, escapes values inside HTML, and cleans values that are HTML themselves. */
export const fixInsecureDomManipulation: Fixer<HtmlSink> = ({ node, kind, hasMarkup, parts, isHtml }, { ast, code, isReact }): Fix => {
  if (hasMarkup) {
    const edits: TextEdit[] = parts.flatMap((part) => [
      { from: part.start!, to: part.start!, insert: "escapeHtml(", shared: true as const },
      { from: part.end!, to: part.end!, insert: ")", shared: true as const },
    ]);
    if (!/\bescapeHtml\b/.test(code)) {
      const end = code.trimEnd().length;
      edits.push({ from: end, to: end, insert: helper(hasTypes(ast)), shared: true });
    }
    return {
      label: "Escape the values",
      edits,
      caution: "Values that contain HTML themselves now show as text. Clean those with a library like DOMPurify instead.",
    };
  }

  if (isHtml) {
    // The value has to stay HTML: clean it, so scripts are taken out.
    const isModule = isReact || ast.program.body.some((item) => t.isImportDeclaration(item) || t.isExportDeclaration(item));
    const edits: TextEdit[] = parts.flatMap((part) => [
      { from: part.start!, to: part.start!, insert: "DOMPurify.sanitize(", shared: true as const },
      { from: part.end!, to: part.end!, insert: ")", shared: true as const },
    ]);
    if (isModule && !/\bDOMPurify\b/.test(code)) edits.push(newImport(ast, code, "DOMPurify", "dompurify"));
    return { label: "Clean the HTML", edits, caution: "Add the dompurify package to the project first." };
  }

  const caution = "Any HTML in the value now shows as text. If it needs to stay HTML, clean it with a library like DOMPurify first.";
  if (t.isAssignmentExpression(node)) {
    const left = node.left as t.MemberExpression;
    const element = source(code, left.object);
    const value = source(code, node.right);
    if (kind === "innerHTML" && node.operator === "=") {
      return { label: "Use textContent", edits: [{ from: left.property.start!, to: left.property.end!, insert: "textContent" }], caution };
    }
    const method = kind === "outerHTML" ? "replaceWith" : "append";
    return { label: `Use ${method}()`, edits: [{ from: node.start!, to: node.end!, insert: `${element}.${method}(${value})` }], caution };
  }
  const { callee } = node as t.CallExpression;
  const { object, property } = callee as t.MemberExpression;
  if (kind === "write") {
    return { label: "Use append()", edits: [{ from: object.start!, to: property.end!, insert: `${source(code, object)}.body.append` }], caution };
  }
  return { label: "Use insertAdjacentText", edits: [{ from: property.start!, to: property.end!, insert: "insertAdjacentText" }], caution };
};
