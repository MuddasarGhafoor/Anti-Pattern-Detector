import * as t from "@babel/types";
import { keyName, unwrap } from "@/lib/detector/ast";
import { indentAt } from "@/lib/detector/edits";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import type { UnprotectedCookie } from "@/lib/rules/abeera/unprotected-cookies";

/** Adds a property to an object literal, on its own line when the others are too. */
export function addProperty(code: string, object: t.ObjectExpression, text: string): TextEdit {
  const last = object.properties.at(-1);
  if (!last) return { from: object.start!, to: object.end!, insert: `{ ${text} }` };
  const onOwnLine = code.slice(object.start!, object.properties[0].start!).includes("\n");
  return { from: last.end!, to: last.end!, insert: onOwnLine ? `,\n${indentAt(code, last.start!)}${text}` : `, ${text}` };
}

/** Adds `; Secure` at the end of cookie text. */
function addFlag(code: string, node: t.Expression): TextEdit {
  const value = unwrap(node);
  if (t.isBinaryExpression(value) && (t.isStringLiteral(value.right) || t.isTemplateLiteral(value.right))) return addFlag(code, value.right);
  if (!t.isStringLiteral(value) && !t.isTemplateLiteral(value)) {
    const quote = code.includes("'") && !code.includes('"') ? "'" : '"';
    return { from: node.end!, to: node.end!, insert: ` + ${quote}; Secure${quote}` };
  }
  const end = value.end! - 1;
  const hasSemicolon = /;\s*$/.test(code.slice(value.start! + 1, end));
  return { from: end, to: end, insert: hasSemicolon ? (/\s$/.test(code.slice(0, end)) ? "Secure" : " Secure") : "; Secure" };
}

/** Sets the Secure flag, so the cookie only travels over HTTPS. */
export const fixUnprotectedCookies: Fixer<UnprotectedCookie> = (target, { code }) => {
  const caution = "Browsers only accept the cookie over HTTPS now. Most also allow it on localhost.";
  const label = "Add the Secure flag";
  if (target.kind === "text") return { label, edits: [addFlag(code, target.value)], caution };
  if (target.kind === "session") return { label, edits: [addProperty(code, target.options, "cookie: { secure: true }")], caution };

  const { call, options } = target;
  if (!options) {
    const last = call.arguments.at(-1)!;
    return { label, edits: [{ from: last.end!, to: last.end!, insert: ", { secure: true }" }], caution };
  }
  const existing = options.properties.find((item): item is t.ObjectProperty => t.isObjectProperty(item) && keyName(item.key) === "secure");
  const edit = existing ? { from: existing.value.start!, to: existing.value.end!, insert: "true" } : addProperty(code, options, "secure: true");
  return { label, edits: [edit], caution };
};
