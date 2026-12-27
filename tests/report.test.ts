import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { antiPatternById } from "@/content/anti-patterns";
import { cleanSample, tourSample } from "@/content/samples";
import { analyze } from "@/lib/detector/analyze";
import { buildReport, plainMessage } from "@/lib/detector/report";
import { ok } from "./helpers";

describe("findings copied as Markdown", () => {
  const result = ok(analyze(tourSample.code, { fileName: tourSample.fileName }));
  const text = buildReport(tourSample.fileName, result);

  it("lists every finding with its place", () => {
    assert.ok(text.startsWith(`# Anti-pattern report: ${tourSample.fileName}`));
    assert.equal(text.split("\n").filter((line) => /^- Lines? \d/.test(line)).length, result.findings.length);
    for (const finding of result.findings) {
      assert.ok(text.includes(antiPatternById[finding.ruleId].name), finding.ruleId);
      assert.ok(text.includes(plainMessage(finding.message)), finding.message);
    }
  });

  it("only detects: it never mentions a fix", () => assert.doesNotMatch(text, /fix/i));

  it("says so when there is nothing, or when the code doesn't parse", () => {
    assert.ok(buildReport("a.js", analyze(cleanSample.code, { fileName: cleanSample.fileName })).includes("No anti-patterns found."));
    assert.ok(buildReport("a.js", analyze("const = 1;")).includes("could not be parsed"));
  });
});
