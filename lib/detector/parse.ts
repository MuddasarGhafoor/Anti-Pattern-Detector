import { parse, type ParseError as BabelParseError, type ParserPlugin } from "@babel/parser";
import type { File } from "@babel/types";
import type { ParseError, ParserLanguage } from "@/lib/detector/types";

type Attempt = { language: ParserLanguage; plugins: ParserPlugin[] };

const tsx: Attempt = { language: "typescript", plugins: ["jsx", "typescript"] };
const ts: Attempt = { language: "typescript", plugins: ["typescript"] };
const jsx: Attempt = { language: "javascript", plugins: ["jsx"] };

/**
 * Which parser setups to try, in order. A file name decides it when there is one; pasted code
 * tries TypeScript + JSX first (it also reads plain JavaScript), then the stricter variants.
 */
function attemptsFor(fileName?: string): Attempt[] {
  const extension = fileName?.split(".").pop()?.toLowerCase();
  switch (extension) {
    case "ts":
    case "mts":
    case "cts":
      return [ts, tsx];
    case "tsx":
      return [tsx];
    case "js":
    case "jsx":
    case "mjs":
    case "cjs":
      return [jsx, tsx];
    default:
      return [tsx, ts, jsx];
  }
}

export type ParseOutcome =
  | { ok: true; ast: File; language: ParserLanguage; warnings: ParseError[] }
  | { ok: false; error: ParseError };

function toParseError(error: unknown): ParseError {
  const babel = error as Partial<BabelParseError>;
  const message = (babel.message ?? String(error)).replace(/\s*\(\d+:\d+\)$/, "");
  return {
    message,
    line: babel.loc?.line ?? 1,
    column: babel.loc?.column ?? 0,
    offset: babel.pos ?? 0,
  };
}

/** Parses JavaScript, JSX, TypeScript or TSX into a Babel AST. */
export function parseCode(code: string, fileName?: string): ParseOutcome {
  let best: { ast: File; language: ParserLanguage; warnings: ParseError[] } | null = null;
  let firstError: ParseError | null = null;

  for (const attempt of attemptsFor(fileName)) {
    try {
      const ast = parse(code, {
        sourceType: "unambiguous",
        plugins: attempt.plugins,
        // Recover from small mistakes (like a duplicate declaration) so the rest still gets checked.
        errorRecovery: true,
        // Pasted snippets are often pieces of a bigger file.
        allowReturnOutsideFunction: true,
        allowAwaitOutsideFunction: true,
        allowImportExportEverywhere: true,
        allowNewTargetOutsideFunction: true,
        allowSuperOutsideMethod: true,
        allowUndeclaredExports: true,
      });
      const warnings = ast.errors.map(toParseError);
      if (warnings.length === 0) return { ok: true, ast, language: attempt.language, warnings };
      if (!best || warnings.length < best.warnings.length) {
        best = { ast, language: attempt.language, warnings };
      }
    } catch (error) {
      firstError ??= toParseError(error);
    }
  }

  if (best) return { ok: true, ...best };
  return { ok: false, error: firstError ?? { message: "Could not read this code.", line: 1, column: 0, offset: 0 } };
}
