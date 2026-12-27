import * as t from "@babel/types";
import { indentAt, indentUnit, outerRange, source } from "@/lib/detector/edits";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import type { CrossOriginMessage } from "@/lib/rules/abeera/unverified-cross-origin-communication";

/** Names the receiving site when sending, and checks the sender when receiving. */
export const fixUnverifiedCrossOriginCommunication: Fixer<CrossOriginMessage> = (target, { code }) => {
  if (target.kind === "send") {
    return {
      label: "Name the receiving site",
      edits: [{ from: target.wildcard.start!, to: target.wildcard.end!, insert: target.origin }],
      caution: target.isKnown ? undefined : "This only reaches pages of your own site. Put the other site's address here if the message is for another one.",
    };
  }

  const { handler } = target;
  const [event] = handler.params;
  const edits: TextEdit[] = [];
  let origin = "origin";
  if (t.isObjectPattern(event)) {
    const last = event.properties.at(-1);
    edits.push(last ? { from: last.end!, to: last.end!, insert: ", origin" } : { from: event.start!, to: event.end!, insert: "{ origin }" });
  } else origin = `${(event as t.Identifier).name}.origin`;

  const check = `if (${origin} !== window.location.origin) return;`;
  const { body } = handler;
  const indent = indentAt(code, handler.start!);
  const unit = indentUnit(code);
  if (!t.isBlockStatement(body)) {
    edits.push({ ...outerRange(code, body), insert: `{\n${indent}${unit}${check}\n${indent}${unit}${source(code, body)};\n${indent}}` });
  } else {
    const first = body.body[0];
    const sameLine = first && !code.slice(body.start!, first.start!).includes("\n");
    const inner = first && !sameLine ? indentAt(code, first.start!) : indent + unit;
    if (sameLine) edits.push({ from: first.start!, to: first.start!, insert: `${check} ` });
    else if (first) edits.push({ from: first.start!, to: first.start!, insert: `${check}\n${inner}` });
    else edits.push({ from: body.start!, to: body.end!, insert: `{\n${inner}${check}\n${indent}}` });
  }
  return {
    label: "Check the sender",
    edits,
    caution: "This accepts messages from your own site only. Put the other site's address here if they come from another one.",
  };
};
