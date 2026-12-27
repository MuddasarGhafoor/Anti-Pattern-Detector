import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { antiPatternById, antiPatternIds, antiPatterns } from "@/content/anti-patterns";
import { exampleSnippet, heroSnippet } from "@/content/home";
import { paperById } from "@/content/papers";
import { cleanSample, memberSamples, patternSamples, tourSample } from "@/content/samples";
import { team } from "@/content/team";
import { analyze } from "@/lib/detector/analyze";
import { defaultSettings, normalizeSettings } from "@/lib/detector/settings";
import { rules } from "@/lib/rules";
import { idsIn, ok } from "./helpers";

describe("the 20 anti-patterns", () => {
  it("has a rule for each, in the same order", () => {
    assert.equal(antiPatternIds.length, 20);
    assert.deepEqual(rules.map((rule) => rule.id), [...antiPatternIds]);
    assert.deepEqual(antiPatterns.map((pattern) => pattern.id), [...antiPatternIds]);
  });

  it("gives five to each member, in the member's folder", () => {
    for (const member of team) {
      const own = antiPatterns.filter((pattern) => pattern.owner === member.id);
      assert.equal(own.length, 5, member.name);
      for (const { id } of own) {
        assert.ok(existsSync(`lib/rules/${member.id}/${id}.ts`), `lib/rules/${member.id}/${id}.ts`);
      }
    }
  });

  it("names the paper and what the paper calls it", () => {
    for (const pattern of antiPatterns) {
      assert.ok(paperById[pattern.paper], pattern.id);
      assert.ok(pattern.paperName, pattern.id);
    }
  });

  it("runs React rules only on React code", () => {
    for (const rule of rules) assert.equal(Boolean(rule.reactOnly), antiPatternById[rule.id].category === "React", rule.id);
  });
});

describe("catalog examples", () => {
  for (const pattern of antiPatterns) {
    it(pattern.name, () => {
      const found = idsIn(pattern.example);
      assert.ok(found.includes(pattern.id), "the example has the anti-pattern");
      assert.deepEqual([...new Set(found)], [pattern.id], "and no other one");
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

  it("finds something in both examples on the home page", () => {
    for (const { code, fileName } of [heroSnippet, exampleSnippet]) assert.ok(idsIn(code, fileName).length >= 4, fileName);
  });
});

describe("findings", () => {
  it("points at the code it is about", () => {
    const code = `async function load(id) {\n  const user = await find(id);\n  return await save(user);\n}\n`;
    const [finding] = ok(analyze(code)).findings;
    assert.equal(finding.ruleId, "async-function-awaited-return");
    assert.equal(finding.line, 3);
    assert.match(code.slice(finding.from, finding.to), /await/);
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
