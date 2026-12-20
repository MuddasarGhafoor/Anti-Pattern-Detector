import { classHighlighter, highlightCode } from "@lezer/highlight";
import { parser } from "@lezer/javascript";

const jsParser = parser.configure({ dialect: "jsx ts" });

export type Token = { text: string; className: string };

/** Splits code into lines of highlighted tokens (Lezer `tok-*` classes, styled in globals.css). */
export function highlightLines(code: string): Token[][] {
  const tree = jsParser.parse(code);
  const lines: Token[][] = [[]];
  highlightCode(
    code,
    tree,
    classHighlighter,
    (text, classes) => lines[lines.length - 1].push({ text, className: classes }),
    () => lines.push([]),
  );
  return lines;
}
