import { formatRange } from "@/lib/detector/format";
import type { Rule, RuleHit } from "@/lib/detector/types";

const TAB_WIDTH = 4;

/** Width of a line as an editor shows it (tabs count as 4 columns). */
function visualWidth(line: string) {
  let width = 0;
  for (const char of line) width += char === "\t" ? TAB_WIDTH - (width % TAB_WIDTH) : 1;
  return width;
}

/** Offset in the line where the visual width passes `limit`. */
function overflowIndex(line: string, limit: number) {
  let width = 0;
  for (let i = 0; i < line.length; i++) {
    width += line[i] === "\t" ? TAB_WIDTH - (width % TAB_WIDTH) : 1;
    if (width > limit) return i;
  }
  return line.length;
}

/**
 * Lengthy Lines: lines longer than the limit are hard to read and review.
 * Lines with a URL are skipped (like ESLint's max-len `ignoreUrls`), since URLs can't be split.
 */
export const lengthyLines: Rule = {
  id: "lengthy-lines",
  detect({ lines, settings, language }) {
    const hits: RuleHit[] = [];
    const limit = settings.maxLineLength;

    for (let line = 1; line <= lines.count; line++) {
      const text = lines.get(line);
      const width = visualWidth(text);
      if (width <= limit || /https?:\/\//.test(text)) continue;

      const start = lines.start(line);
      const end = lines.end(line);
      hits.push({
        message: `This line is ${width} characters long (limit ${limit}).`,
        from: start + overflowIndex(text, limit),
        to: end,
        line,
        endLine: line,
        fix: {
          label: "Wrap the line",
          caution: "Reformats the statement on this line with Prettier.",
          transform: (code) => formatRange(code, start, end, { printWidth: limit, typescript: language === "typescript" }),
        },
      });
    }
    return hits;
  },
};
