/**
 * Prettier, loaded only when a fix needs it (it's large). Used to wrap lengthy lines.
 * The code's own style (quotes, semicolons, indentation) is detected and kept.
 */

type FormatOptions = { printWidth: number; typescript: boolean };

function detectStyle(code: string) {
  const single = (code.match(/'[^'\n]*'/g) ?? []).length;
  const double = (code.match(/"[^"\n]*"/g) ?? []).length;
  const statementEnds = code.split("\n").filter((line) => /[\w)\]'"`]\s*;?\s*$/.test(line));
  const withSemi = statementEnds.filter((line) => /;\s*$/.test(line)).length;
  const tabs = /^\t/m.test(code);
  const sizes = [...code.matchAll(/^( +)\S/gm)].map((match) => match[1].length).filter((size) => size > 0);
  const tabWidth = sizes.length ? Math.min(...sizes) : 2;
  return {
    singleQuote: single > double,
    semi: withSemi >= statementEnds.length / 2,
    useTabs: tabs,
    tabWidth: tabWidth > 0 && tabWidth <= 8 ? tabWidth : 2,
  };
}

/** The babel plugin also has the `babel-ts` parser, so TypeScript doesn't need Prettier's larger typescript plugin. */
async function loadPrettier() {
  const [prettier, babel, estree] = await Promise.all([
    import("prettier/standalone"),
    import("prettier/plugins/babel"),
    import("prettier/plugins/estree"),
  ]);
  return { prettier, plugins: [babel, estree] };
}

/** Formats only the statement(s) between `from` and `to`; the rest of the file is untouched. */
export async function formatRange(code: string, from: number, to: number, options: FormatOptions): Promise<string> {
  const { prettier, plugins } = await loadPrettier();
  const formatted = await prettier.format(code, {
    parser: options.typescript ? "babel-ts" : "babel",
    plugins,
    printWidth: options.printWidth,
    rangeStart: from,
    rangeEnd: to,
    ...detectStyle(code),
  });
  // Prettier always ends the file with a line break; keep the original ending.
  return !code.endsWith("\n") && formatted.endsWith("\n") ? formatted.slice(0, -1) : formatted;
}
