import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { antiPatternById, antiPatterns, type AntiPatternId } from "@/content/anti-patterns";
import { tourSample } from "@/content/samples";
import { addEvent, fixedAutomatically, hashCode, MAX_EVENTS, snapshotOf, startSession, type ActivitySession } from "@/lib/activity";
import { analyze, fixAll } from "@/lib/detector/analyze";
import { gradeFor, percent, qualityScore, summarize } from "@/lib/detector/quality";
import { buildQualityReport, buildReport } from "@/lib/detector/report";
import { defaultSettings } from "@/lib/detector/settings";
import type { AnalysisResult } from "@/lib/detector/types";
import { canFix } from "@/lib/edition";
import { ok } from "./helpers";

describe("quality score", () => {
  const finding = (ruleId: AntiPatternId) => ({ ruleId });

  it("starts at 100 and takes 5, 3 and 1 points per high, medium and low finding", () => {
    assert.equal(qualityScore([]), 100);
    assert.equal(antiPatternById["json-injection"].severity, "high");
    assert.equal(qualityScore([finding("json-injection")]), 95);
    const medium = antiPatterns.find((pattern) => pattern.severity === "medium")!.id;
    const low = antiPatterns.find((pattern) => pattern.severity === "low")!.id;
    assert.equal(qualityScore([finding("json-injection"), finding(medium), finding(low)]), 91);
  });

  it("never goes below 0", () => {
    assert.equal(qualityScore(Array.from({ length: 40 }, () => finding("json-injection"))), 0);
  });

  it("grades A to F", () => {
    assert.deepEqual([100, 90, 89, 80, 79, 70, 69, 60, 59, 0].map(gradeFor), ["A", "A", "B", "B", "C", "C", "D", "D", "F", "F"]);
  });

  it("counts checks that ran and passed, skipping React checks for plain JavaScript", () => {
    const result = ok(analyze(`document.cookie = "a=" + a;\n`));
    const summary = summarize(result, defaultSettings);
    assert.deepEqual(summary.checks, { enabled: 20, ran: 15, passed: 14 });
    assert.equal(summary.findings, 1);
    assert.deepEqual(summary.bySeverity, { high: 0, medium: 1, low: 0 });
    assert.equal(summary.byMember.abeera, 1);
  });

  it("leaves turned-off checks out", () => {
    const settings = { ...defaultSettings, disabled: ["unprotected-cookies" as const] };
    const summary = summarize(ok(analyze(`document.cookie = "a=" + a;\n`, { settings })), settings);
    assert.equal(summary.checks.enabled, 19);
    assert.equal(summary.byPattern["unprotected-cookies"], 0);
  });

  it("rounds percentages and handles nothing to divide by", () => {
    assert.equal(percent(1, 3), 33);
    assert.equal(percent(2, 3), 67);
    assert.equal(percent(5, 0), 0);
  });
});

describe("activity history", () => {
  const code = tourSample.code;
  const result = analyze(code, { fileName: tourSample.fileName });
  const input = (at: number, text = code, checked: AnalysisResult | null = result) => ({ code: text, fileName: "a.jsx", result: checked, now: at });

  it("fingerprints code", () => {
    assert.equal(hashCode("abc"), hashCode("abc"));
    assert.notEqual(hashCode("abc"), hashCode("abd"));
    assert.match(hashCode(""), /^[0-9a-f]{8}$/);
  });

  it("starts with a shared event that has the findings and score", () => {
    const session = startSession(input(1000), "paste", "Pasted code");
    assert.equal(session.events.length, 1);
    assert.equal(session.events[0].kind, "shared");
    assert.equal(session.original, code);
    const { findings, score, lines } = session.events[0];
    assert.deepEqual({ findings, score, lines }, snapshotOf(result));
    assert.equal(snapshotOf(null).findings, null);
  });

  it("merges edits close together, but not fixes", () => {
    let session = startSession(input(0), "paste", "Pasted code");
    session = addEvent(session, { kind: "edit", label: "Edited the code" }, input(10_000));
    session = addEvent(session, { kind: "edit", label: "Edited the code" }, input(30_000));
    assert.equal(session.events.length, 2);
    assert.equal(session.events[1].since, 10_000);
    session = addEvent(session, { kind: "edit", label: "Edited the code" }, input(120_000));
    assert.equal(session.events.length, 3);
    session = addEvent(session, { kind: "fix", label: "Fixed: JSON Injection" }, input(121_000));
    session = addEvent(session, { kind: "fix", label: "Fixed: JSON Injection" }, input(122_000));
    assert.equal(session.events.length, 5);
  });

  it("counts what the automatic fixes removed, minus undos", () => {
    const at = (findings: number, kind: ActivitySession["events"][number]["kind"]) => ({ at: 0, kind, label: kind, findings, score: 100 - findings, lines: 10 });
    const session: ActivitySession = {
      version: 1,
      fileName: "a.jsx",
      source: "paste",
      sharedAt: 0,
      original: "",
      codeHash: "",
      events: [at(10, "shared"), { ...at(4, "fix-all"), fixed: 6 }, at(6, "undo"), { ...at(5, "fix"), fixed: 1 }],
    };
    assert.equal(fixedAutomatically(session), 5);
  });

  it("works out how many findings Fix all removed", () => {
    const fixed = fixAll(code, { fileName: tourSample.fileName }).code;
    let session = startSession(input(0), "paste", "Pasted code");
    session = addEvent(session, { kind: "fix-all", label: "Fix all" }, input(1000, fixed, analyze(fixed, { fileName: tourSample.fileName })));
    assert.equal(session.events[1].findings, 0);
    assert.equal(session.events[1].fixed, session.events[0].findings);
  });

  it("keeps the shared event when the history gets long", () => {
    let session = startSession(input(0), "paste", "Pasted code");
    for (let index = 1; index <= MAX_EVENTS + 20; index++) {
      session = addEvent(session, { kind: "fix", label: `Fix ${index}` }, input(index * 1000));
    }
    assert.equal(session.events.length, MAX_EVENTS);
    assert.equal(session.events[0].kind, "shared");
    assert.equal(session.events.at(-1)!.label, `Fix ${MAX_EVENTS + 20}`);
  });
});

/** Run once per version: `pnpm test` also starts this file with NEXT_PUBLIC_EDITION=detect. */
describe(`reports in the ${canFix ? "refactoring" : "detection"} version`, () => {
  const result = ok(analyze(tourSample.code, { fileName: tourSample.fileName, fixes: canFix }));
  const session = startSession({ code: tourSample.code, fileName: tourSample.fileName, result, now: 0 }, "paste", "Pasted code");
  const summary = summarize(result, defaultSettings);
  const quality = buildQualityReport({
    fileName: tourSample.fileName,
    result,
    now: summary,
    shared: summary,
    session,
    fixedAutomatically: 0,
    formatTime: () => "28 Dec 2026, 5:31 AM",
  });

  it("writes the summary, history and findings as Markdown", () => {
    for (const heading of ["# Code quality report: signup-form.jsx", "## Summary", "## By member", "## By anti-pattern", "## Activity", "## Findings now"]) {
      assert.ok(quality.includes(heading), `missing ${heading}`);
    }
    assert.ok(quality.includes("| Quality score |"));
    assert.ok(quality.includes("Pasted code"));
  });

  it("writes tables with the same number of cells in every row", () => {
    const rows = quality.split("\n").filter((line) => line.startsWith("| "));
    const widths = rows.map((line) => line.replace(/\\\|/g, "").split("|").length);
    const table = quality.split("## Findings now")[1].split("\n").filter((line) => line.startsWith("| "));
    assert.equal(new Set(table.map((line) => line.replace(/\\\|/g, "").split("|").length)).size, 1);
    assert.ok(widths.every((width) => width >= 4));
  });

  it("mentions fixes only when this version can fix", () => {
    for (const text of [quality, buildReport(tourSample.fileName, result)]) assert.equal(/fix/i.test(text), canFix, text);
  });
});
