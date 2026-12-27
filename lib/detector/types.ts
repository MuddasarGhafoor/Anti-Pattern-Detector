import type { File } from "@babel/types";
import type { AntiPatternId } from "@/content/anti-patterns";
import type { ComponentInfo } from "@/lib/detector/react";
import type { LineIndex } from "@/lib/detector/lines";

/** One text replacement, in character offsets of the code being analyzed. */
export type TextEdit = {
  from: number;
  to: number;
  insert: string;
};

/**
 * What a rule reports. `target` holds what the rule learned about the code. Anti-Pattern Fixer has
 * the same rules and writes its fixes from it; showing a finding only takes the message and range.
 */
export type RuleHit<Target = unknown> = {
  message: string;
  /** Range underlined in the editor. */
  from: number;
  to: number;
  target: Target;
};

export type Finding = {
  /** Stable key: rule + position. */
  key: string;
  ruleId: AntiPatternId;
  message: string;
  from: number;
  to: number;
  line: number;
  endLine: number;
};

export type ParserLanguage = "javascript" | "typescript";

export type RuleContext = {
  code: string;
  ast: File;
  lines: LineIndex;
  language: ParserLanguage;
  /** True when the code uses React (JSX, a react import or a class component). */
  isReact: boolean;
  components: ComponentInfo[];
};

/**
 * Finds one anti-pattern. Code that has a good reason to look that way isn't reported: a rule only
 * reports code that the paper's refactoring could be applied to safely.
 */
export type Rule<Target = unknown> = {
  id: AntiPatternId;
  /** React rules only run on React code. */
  reactOnly?: boolean;
  detect: (context: RuleContext) => RuleHit<Target>[];
};

export type ParseError = { message: string; line: number; column: number; offset: number };

export type AnalysisResult =
  | {
      ok: true;
      findings: Finding[];
      language: ParserLanguage;
      isReact: boolean;
      componentCount: number;
      lineCount: number;
      /** Syntax problems Babel could recover from (analysis still ran). */
      warnings: ParseError[];
    }
  | { ok: false; error: ParseError; lineCount: number };

