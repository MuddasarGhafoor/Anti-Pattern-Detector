import { readFileSync } from "node:fs";
import { analyze } from "@/lib/detector/analyze";
import type { AnalysisResult } from "@/lib/detector/types";

/** The result, or an error when the code didn't parse. */
export function ok(result: AnalysisResult) {
  if (!result.ok) throw new Error(`Did not parse: ${result.error.message} (line ${result.error.line})`);
  return result;
}

export const idsIn = (code: string, fileName?: string) => ok(analyze(code, { fileName })).findings.map((finding) => finding.ruleId as string);

export type Case = { title: string; before: string; finds: string[]; after: string };

/**
 * Reads tests/cases/<name>.txt. A case is a title, the code, the anti-patterns in it (in order)
 * and the code after Fix all:
 *
 *   === title
 *   code
 *   --- rule-id rule-id      ("--- nothing" when the code is fine as it is)
 *   code after Fix all
 */
export function readCases(name: string): Case[] {
  const text = readFileSync(new URL(`./cases/${name}.txt`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  return text
    .split(/^=== /m)
    .slice(1)
    .map((part) => {
      const [, title, before, ids, after] = /^(.*)\n([\s\S]*?)\n--- (.*)\n?([\s\S]*)$/.exec(part)!;
      const finds = ids === "nothing" ? [] : ids.split(" ");
      return { title, before, finds, after: finds.length ? after.trimEnd() : before };
    });
}
