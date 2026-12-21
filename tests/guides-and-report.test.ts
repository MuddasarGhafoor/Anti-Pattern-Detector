import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { antiPatternById, antiPatternIds, antiPatterns, type AntiPatternId } from "@/content/anti-patterns";
import { memberSamples, tourSample } from "@/content/samples";
import { addEvent, fixedAutomatically, hashCode, MAX_EVENTS, snapshotOf, startSession, type ActivitySession } from "@/lib/activity";
import { analyze } from "@/lib/detector/analyze";
import { gradeFor, percent, qualityScore, summarize } from "@/lib/detector/quality";
import { buildQualityReport } from "@/lib/detector/report";
import { defaultSettings } from "@/lib/detector/settings";
import type { AnalysisResult, Finding } from "@/lib/detector/types";

const manual = antiPatterns.filter((pattern) => pattern.autoFix === null);

function onlyRule(id: AntiPatternId) {
  return { ...defaultSettings, disabled: antiPatternIds.filter((other) => other !== id) };
}

function findingsOf(code: string, id: AntiPatternId, fileName?: string): Finding[] {
  const result = analyze(code, { settings: onlyRule(id), fileName });
  assert.ok(result.ok, result.ok ? "" : `Parse error: ${result.error.message}`);
  return result.findings;
}

function ok(result: AnalysisResult) {
  assert.ok(result.ok);
  return result;
}

describe("step-by-step guides", () => {
  it("covers exactly the six anti-patterns without an automatic fix", () => {
    assert.deepEqual(
      manual.map((pattern) => pattern.id),
      ["force-update", "inheritance-instead-of-composition", "direct-dom-manipulation", "too-many-props", "large-component", "large-file"],
    );
  });

  for (const pattern of manual) {
    it(`gives ${pattern.id} a usable guide on its catalog example`, () => {
      const findings = findingsOf(pattern.bad, pattern.id);
      assert.ok(findings.length > 0, "the example has no finding");
      for (const finding of findings) {
        const guide = finding.guide;
        assert.ok(guide, `no guide for: ${finding.message}`);
        assert.ok(guide.id.startsWith(pattern.id), `guide id ${guide.id} should start with the rule id`);
        assert.ok(guide.steps.length >= 3, `only ${guide.steps.length} steps`);
        assert.equal(new Set(guide.steps.map((step) => step.title)).size, guide.steps.length, "step titles repeat");
        for (const step of guide.steps) {
          assert.ok(step.title.trim() && step.text.trim(), "empty step");
          assert.ok(!/undefined|null|NaN|\[object/.test(step.title + step.text + (step.code ?? "")), `odd text in step: ${step.title}`);
          if (step.at) {
            assert.ok(step.at.from >= 0 && step.at.from <= step.at.to && step.at.to <= pattern.bad.length, `bad range in ${step.title}`);
          }
        }
      }
    });
  }

  it("gives every manual finding in the example files a guide", () => {
    for (const sample of [tourSample, ...memberSamples]) {
      const result = ok(analyze(sample.code, { fileName: sample.fileName }));
      for (const finding of result.findings) {
        if (antiPatternById[finding.ruleId].autoFix === null) assert.ok(finding.guide, `${sample.id}: no guide for ${finding.ruleId}`);
      }
    }
  });

  it("keeps the guide id while the code around it changes, and moves its ranges", () => {
    const code = antiPatternById["force-update"].bad;
    const before = findingsOf(code, "force-update")[0].guide!;
    const prefix = "// a note at the top\n\n";
    const after = findingsOf(prefix + code, "force-update")[0].guide!;
    assert.equal(after.id, before.id);
    const first = before.steps.find((step) => step.at)!;
    const moved = after.steps.find((step) => step.title === first.title)!;
    assert.equal(moved.at!.from, first.at!.from + prefix.length);
  });

  it("uses the names from the code", () => {
    const props = findingsOf(antiPatternById["too-many-props"].bad, "too-many-props")[0].guide!;
    const grouping = props.steps.map((step) => step.code ?? "").join("\n");
    assert.match(grouping, /function ProfileCard\(\{ person, address, job \}\)/);

    const component = findingsOf(antiPatternById["large-component"].bad, "large-component")[0].guide!;
    assert.ok(component.steps.some((step) => step.code?.includes("function useTodos()")), "expected a useTodos hook");

    const file = findingsOf(antiPatternById["large-file"].bad, "large-file")[0].guide!;
    assert.ok(file.steps.some((step) => step.text.includes("`Header.jsx`")), "expected Header.jsx (plain JavaScript)");
  });

  it("suggests .tsx files for TypeScript code", () => {
    const code = `type P = { name: string };
export function A({ name }: P) { return <p>{name}</p>; }
export function B() { return <p>b</p>; }
export function C() { return <p>c</p>; }`;
    const guide = findingsOf(code, "large-file")[0].guide!;
    assert.ok(guide.steps.some((step) => /`[ABC]\.tsx`/.test(step.text)));
  });
});

describe("quality score", () => {
  const finding = (ruleId: AntiPatternId) => ({ ruleId });

  it("starts at 100 and takes 5, 3 and 1 points per high, medium and low finding", () => {
    assert.equal(qualityScore([]), 100);
    assert.equal(antiPatternById["use-of-eval"].severity, "high");
    assert.equal(qualityScore([finding("use-of-eval")]), 95);
    const medium = antiPatterns.find((pattern) => pattern.severity === "medium")!.id;
    const low = antiPatterns.find((pattern) => pattern.severity === "low")!.id;
    assert.equal(qualityScore([finding("use-of-eval"), finding(medium), finding(low)]), 91);
  });

  it("never goes below 0", () => {
    assert.equal(qualityScore(Array.from({ length: 40 }, () => finding("use-of-eval"))), 0);
  });

  it("grades A to F", () => {
    assert.deepEqual([100, 90, 89, 80, 79, 70, 69, 60, 59, 0].map(gradeFor), ["A", "A", "B", "B", "C", "C", "D", "D", "F", "F"]);
  });

  it("counts checks that ran and passed, skipping React checks for plain JavaScript", () => {
    const result = ok(analyze("var a = 1;\nif (a == 1) console.log(a);\n"));
    const summary = summarize(result, defaultSettings);
    const reactRules = antiPatterns.filter((pattern) => pattern.category === "React" && pattern.id !== "large-file").length;
    assert.equal(summary.checks.enabled, 20);
    assert.equal(summary.checks.ran, 20 - reactRules);
    assert.equal(summary.checks.passed, summary.checks.ran - new Set(result.findings.map((item) => item.ruleId)).size);
    assert.equal(summary.findings, result.findings.length);
    assert.equal(
      Object.values(summary.bySeverity).reduce((sum, value) => sum + value, 0),
      result.findings.length,
    );
  });

  it("leaves turned-off checks out", () => {
    const settings = { ...defaultSettings, disabled: ["loose-equality" as const] };
    const summary = summarize(ok(analyze("if (a == 1) b();\n", { settings })), settings);
    assert.equal(summary.checks.enabled, 19);
    assert.equal(summary.byPattern["loose-equality"], 0);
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
    session = addEvent(session, { kind: "fix", label: "Fixed: Loose Equality" }, input(121_000));
    session = addEvent(session, { kind: "fix", label: "Fixed: Loose Equality" }, input(122_000));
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

  it("works out how many findings a fix removed", () => {
    const fixed = analyze("if (a === 1) b();\n");
    let session = startSession(input(0, "if (a == 1) b();\n", analyze("if (a == 1) b();\n")), "paste", "Pasted code");
    session = addEvent(session, { kind: "fix", label: "Fixed: Loose Equality" }, input(1000, "if (a === 1) b();\n", fixed));
    assert.equal(session.events[1].fixed, (session.events[0].findings ?? 0) - (session.events[1].findings ?? 0));
    assert.ok((session.events[1].fixed ?? 0) >= 1);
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

describe("quality report export", () => {
  it("writes the summary, history and findings as Markdown", () => {
    const original = ok(analyze(tourSample.code, { fileName: tourSample.fileName }));
    const now = original;
    const session = startSession({ code: tourSample.code, fileName: tourSample.fileName, result: original, now: 0 }, "paste", "Pasted code");
    const text = buildQualityReport({
      fileName: tourSample.fileName,
      result: now,
      now: summarize(now, defaultSettings),
      shared: summarize(original, defaultSettings),
      session,
      fixedAutomatically: 0,
      formatTime: () => "21 Dec 2026, 5:31 AM",
    });
    for (const heading of ["# Code quality report: signup-form.jsx", "## Summary", "## By member", "## By anti-pattern", "## Activity", "## Findings now"]) {
      assert.ok(text.includes(heading), `missing ${heading}`);
    }
    assert.ok(text.includes("| Quality score |"));
    assert.ok(text.includes("Pasted code"));
  });
});
