import type { File } from "@babel/types";
import type { AntiPatternId } from "@/content/anti-patterns";
import type { ComponentInfo } from "@/lib/detector/react";
import type { LineIndex } from "@/lib/detector/lines";
import type { DetectorSettings } from "@/lib/detector/settings";

/** One text replacement, in character offsets of the code being analyzed. */
export type TextEdit = { from: number; to: number; insert: string };

/**
 * An automatic refactoring for one finding. Most fixes are plain text edits; a few (like
 * reformatting a long line) need to run a formatter, so they provide `transform` instead.
 */
export type Fix = {
  /** Button label, e.g. "Use ===". */
  label: string;
  edits?: TextEdit[];
  transform?: (code: string) => Promise<string>;
  /** Shown next to the fix when it could change behaviour in rare cases. */
  caution?: string;
  /** A guess (like a spelling correction): offered per finding, but skipped by "Fix all". */
  guess?: boolean;
};

/** What a rule reports. Line numbers are worked out from the offsets unless given. */
export type RuleHit = {
  message: string;
  /** Range underlined in the editor. */
  from: number;
  to: number;
  /** Lines shown in the results (1-based). Default: the lines of `from`..`to`. */
  line?: number;
  endLine?: number;
  fix?: Fix;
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
  settings: DetectorSettings;
};

export type Rule = {
  id: AntiPatternId;
  /** React rules only run on React code. */
  reactOnly?: boolean;
  detect: (context: RuleContext) => RuleHit[];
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
