import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { antiPatternById, antiPatternIds, antiPatterns } from "@/content/anti-patterns";
import { heroSnippet, refactorSnippet } from "@/content/home";
import { paperById } from "@/content/papers";
import { cleanSample, memberSamples, patternSamples, samples, tourSample } from "@/content/samples";
import { team } from "@/content/team";
import { analyze, applyFix, fixAll } from "@/lib/detector/analyze";
import { defaultSettings, normalizeSettings } from "@/lib/detector/settings";
import { fixers } from "@/lib/fixes";
import { rules } from "@/lib/rules";
import { idsIn, ok } from "./helpers";

describe("the 20 anti-patterns", () => {
  it("has a rule and a fix for each, in the same order", () => {
    assert.equal(antiPatternIds.length, 20);
    assert.deepEqual(rules.map((rule) => rule.id), [...antiPatternIds]);
    assert.deepEqual(antiPatterns.map((pattern) => pattern.id), [...antiPatternIds]);
    assert.deepEqual(Object.keys(fixers).sort(), [...antiPatternIds].sort());
  });

  it("gives five to each member, in the member's folders", () => {
    for (const member of team) {
      const own = antiPatterns.filter((pattern) => pattern.owner === member.id);
      assert.equal(own.length, 5, member.name);
      for (const { id } of own) {
        for (const folder of ["rules", "fixes"]) assert.ok(existsSync(`lib/${folder}/${member.id}/${id}.ts`), `lib/${folder}/${member.id}/${id}.ts`);
      }
    }
  });

  it("names the paper and what the paper calls it", () => {
    for (const pattern of antiPatterns) {
      assert.ok(paperById[pattern.paper], pattern.id);
      assert.ok(pattern.paperName && pattern.fix && pattern.autoFix, pattern.id);
    }
  });

  it("runs React rules only on React code", () => {
    for (const rule of rules) assert.equal(Boolean(rule.reactOnly), antiPatternById[rule.id].category === "React", rule.id);
  });
});

describe("catalog examples", () => {
  for (const pattern of antiPatterns) {
    it(pattern.name, () => {
      const found = idsIn(pattern.bad);
      assert.ok(found.includes(pattern.id), "the example has the anti-pattern");
      assert.deepEqual([...new Set(found)], [pattern.id], "and no other one");
      assert.deepEqual(idsIn(pattern.good), [], "the solution has none");
      assert.equal(fixAll(pattern.bad).code, pattern.good, "Fix all gives the solution");
    });
  }
});

describe("example files", () => {
  it("has a tour with something from every member", () => {
    const owners = new Set(idsIn(tourSample.code, tourSample.fileName).map((id) => antiPatternById[id as keyof typeof antiPatternById].owner));
    assert.equal(owners.size, team.length);
  });

  for (const sample of memberSamples) {
    it(`shows all five of ${sample.owner}'s anti-patterns and nothing else`, () => {
      const expected = antiPatterns.filter((pattern) => pattern.owner === sample.owner).map((pattern) => pattern.id as string);
      assert.deepEqual([...new Set(idsIn(sample.code, sample.fileName))].sort(), expected.sort());
    });
  }

  it("has a clean file without findings", () => assert.deepEqual(idsIn(cleanSample.code, cleanSample.fileName), []));

  it("has one example per anti-pattern", () => assert.equal(patternSamples.length, 20));

  for (const sample of [...samples, { id: "home page", ...heroSnippet }, { id: "home page (refactoring)", ...refactorSnippet }]) {
    it(`fixes everything in ${sample.id}`, () => {
      const { findings } = ok(analyze(sample.code, { fileName: sample.fileName, fixes: true }));
      assert.ok(findings.every((finding) => finding.fix), "every finding has a fix");
      assert.deepEqual(idsIn(fixAll(sample.code, { fileName: sample.fileName }).code, sample.fileName), []);
    });
  }
});

describe("findings", () => {
  it("points at the code it is about", () => {
    const code = `async function load(id) {\n  const user = await find(id);\n  return await save(user);\n}\n`;
    const [finding] = ok(analyze(code)).findings;
    assert.equal(finding.ruleId, "async-function-awaited-return");
    assert.equal(finding.line, 3);
    assert.match(code.slice(finding.from, finding.to), /await/);
  });

  it("is the same with and without fixes", () => {
    for (const sample of samples) {
      const strip = (fixes: boolean) =>
        ok(analyze(sample.code, { fileName: sample.fileName, fixes })).findings.map((finding) => [finding.key, finding.ruleId, finding.message, finding.from, finding.to]);
      assert.deepEqual(strip(true), strip(false), sample.id);
    }
    const detected = ok(analyze(tourSample.code, { fileName: tourSample.fileName, fixes: false })).findings;
    assert.ok(detected.every((finding) => finding.fix === undefined));
  });

  it("leaves out the anti-patterns that are turned off", () => {
    const settings = { ...defaultSettings, disabled: ["unprotected-cookies" as const] };
    assert.deepEqual(ok(analyze(`document.cookie = "a=" + b;`, { settings })).findings, []);
  });

  it("ignores settings it doesn't know", () => {
    assert.deepEqual(normalizeSettings({ disabled: ["loose-equality", "json-injection"], thresholds: { maxProps: 3 } }), { disabled: ["json-injection"] });
    assert.deepEqual(normalizeSettings("nonsense"), defaultSettings);
  });

  it("shows the line of a syntax error", () => {
    const result = analyze("const a = 1;\nconst b = ;\n");
    assert.ok(!result.ok);
    assert.equal(result.error.line, 2);
  });

  it("doesn't look inside strings and comments", () => {
    assert.deepEqual(idsIn(`// document.cookie = "a=b"\nconst help = "return await load()";\n/* new Promise((resolve) => resolve(1)) */\n`), []);
  });
});

describe("applying a fix", () => {
  it("changes only the chosen finding", () => {
    const code = `document.cookie = "a=" + a;\ndocument.cookie = "b=" + b;\n`;
    const [, second] = ok(analyze(code, { fixes: true })).findings;
    assert.equal(applyFix(code, second, "a.js"), `document.cookie = "a=" + a;\ndocument.cookie = "b=" + b + "; Secure";\n`);
  });

  it("fixes one by one until nothing is left, and the code always parses", () => {
    for (const sample of samples) {
      let code = sample.code;
      for (let round = 0; round < 40; round++) {
        const [finding] = ok(analyze(code, { fileName: sample.fileName, fixes: true })).findings;
        if (!finding) break;
        const next = applyFix(code, finding, sample.fileName);
        assert.notEqual(next, code, `${sample.id}: ${finding.ruleId}`);
        code = next;
      }
      assert.deepEqual(idsIn(code, sample.fileName), [], sample.id);
    }
  });

  it("keeps Windows line endings", () => {
    const code = antiPatternById["loop-over-array-with-await"].bad.replace(/\n/g, "\r\n");
    const fixed = fixAll(code).code;
    assert.doesNotMatch(fixed.replace(/\r\n/g, ""), /\n/);
    assert.deepEqual(idsIn(fixed), []);
  });
});
