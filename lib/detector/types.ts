import type { File } from "@babel/types";
import type { AntiPatternId } from "@/content/anti-patterns";
import type { ComponentInfo } from "@/lib/detector/react";
import type { LineIndex } from "@/lib/detector/lines";

/** One text replacement, in character offsets of the code being analyzed. */
export type TextEdit = {
  from: number;
  to: number;
  insert: string;
  /** Several fixes can need this same edit (like one import): "Fix all" then applies it once. */
  shared?: true;
};

/** An automatic refactoring for one finding: small text edits, so the code keeps its formatting. */
export type Fix = {
  /** Button label, e.g. "Remove async". */
  label: string;
  edits: TextEdit[];
  /** Shown next to the fix when there is something to check or set up. */
  caution?: string;
};

/**
 * What a rule reports. `target` holds what the rule learned about the code, so the fix in
 * lib/fixes doesn't have to work it out again.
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
  /** Always there in the refactoring version, never in the detection version. */
  fix?: Fix;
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
 * Finds one anti-pattern. A rule reports code only when the paper's refactoring can be applied
 * to it, so everything it finds can be fixed automatically.
 */
export type Rule<Target = unknown> = {
  id: AntiPatternId;
  /** React rules only run on React code. */
  reactOnly?: boolean;
  detect: (context: RuleContext) => RuleHit<Target>[];
};

/** Writes the refactoring for something a rule found. It must always return one. */
export type Fixer<Target> = (target: Target, context: RuleContext) => Fix;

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

