import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { antiPatternIds, antiPatterns, type AntiPatternId } from "@/content/anti-patterns";
import { cleanSample, memberSamples, samples, tourSample } from "@/content/samples";
import { analyze, applyFix, fixAll } from "@/lib/detector/analyze";
import { parseCode } from "@/lib/detector/parse";
import { defaultSettings } from "@/lib/detector/settings";
import { rules } from "@/lib/rules";

function idsIn(code: string, fileName?: string): AntiPatternId[] {
  const result = analyze(code, { fileName });
  assert.ok(result.ok, result.ok ? "" : `Parse error: ${result.error.message}`);
  return result.findings.map((finding) => finding.ruleId);
}

function count(code: string, id: AntiPatternId, fileName?: string) {
  return idsIn(code, fileName).filter((found) => found === id).length;
}

describe("rule registry", () => {
  it("has exactly one rule per anti-pattern, in the course order", () => {
    assert.deepEqual(
      rules.map((rule) => rule.id),
      [...antiPatternIds],
    );
  });
  it("has a write-up for every anti-pattern", () => {
    assert.deepEqual(
      antiPatterns.map((pattern) => pattern.id),
      [...antiPatternIds],
    );
  });
  it("keeps each rule at lib/rules/<member>/<id>.ts (the site links to it on GitHub)", () => {
    for (const pattern of antiPatterns) {
      assert.ok(existsSync(`lib/rules/${pattern.owner}/${pattern.id}.ts`), `${pattern.owner}/${pattern.id}.ts is missing`);
    }
  });
});

describe("catalog examples", () => {
  for (const pattern of antiPatterns) {
    it(`${pattern.name}: the bad example is detected`, () => {
      assert.ok(count(pattern.bad, pattern.id) > 0);
    });
    it(`${pattern.name}: the good example is clean`, () => {
      assert.equal(count(pattern.good, pattern.id), 0);
    });
    if (pattern.autoFix) {
      it(`${pattern.name}: "Fix all" removes it and keeps the code valid`, async () => {
        const { code } = await fixAll(pattern.bad);
        assert.notEqual(code, pattern.bad);
        assert.equal(count(code, pattern.id), 0);
      });
    }
  }
});

describe("false positives", () => {
  it("allows loop counters and += updates", () => {
    assert.equal(count("let total = 0;\nfor (let i = 0; i < 3; i = i + 1) { total += i; }", "variable-reassign"), 0);
  });
  it("allows filling a variable declared without a value", () => {
    assert.equal(count("let label;\nlabel = 'ready';\nconsole.log(label);", "variable-reassign"), 0);
  });
  it("allows bind that also pre-fills arguments", () => {
    assert.equal(count("const add = function (a, b) { return a + b; };\nconst addOne = add.bind(null, 1);", "extra-bind"), 0);
  });
  it("allows bind when the function uses this", () => {
    assert.equal(count("const f = function () { return this.x; }.bind({ x: 1 });", "extra-bind"), 0);
  });
  it("allows using a function inside another function declared earlier", () => {
    assert.equal(count("function a() { return b(); }\nfunction b() { return 1; }\na();", "use-before-define"), 0);
  });
  it("allows typeof checks and known globals", () => {
    assert.equal(count("if (typeof maybeMissing !== 'undefined') { console.log(window, document, JSON); }", "undeclared-variable"), 0);
  });
  it("ignores TypeScript types", () => {
    assert.equal(count("type User = { name: string };\nconst user: User = { name: 'Ali' };\nconsole.log(user);", "undeclared-variable", "a.ts"), 0);
  });
  it("skips URLs in lengthy lines", () => {
    assert.equal(count(`// See https://example.com/${"a".repeat(120)}`, "lengthy-lines"), 0);
  });
  it("doesn't run React rules on plain JavaScript", () => {
    assert.equal(count("document.getElementById('app').innerHTML = 'Hi';", "direct-dom-manipulation"), 0);
  });
  it("allows controlled inputs and file inputs", () => {
    const code = "function F() {\n  const ref = useRef();\n  return <form><input value={v} onChange={c} /><input type='file' ref={ref} /></form>;\n}";
    assert.equal(count(code, "uncontrolled-components"), 0);
  });
  it("allows two boolean states", () => {
    const code = "import { useState } from 'react';\nfunction F() {\n  const [a] = useState(false);\n  const [b] = useState(true);\n  return <p>{a && b}</p>;\n}";
    assert.equal(count(code, "multiple-booleans-for-state"), 0);
  });
  it("allows extending React.Component", () => {
    assert.equal(count("class A extends React.Component { render() { return <p />; } }", "inheritance-instead-of-composition"), 0);
  });
});

describe("detection details", () => {
  it("finds assignments in while and ternary conditions", () => {
    assert.equal(count("while ((m = next())) {}\nconst y = (z = 1) ? 2 : 3;", "assignment-in-condition"), 2);
  });
  it("finds var redeclarations and reassigned parameters", () => {
    assert.equal(count("function f(a) { a = 2; return a; }\nvar x = 1;\nvar x = 'b';", "variable-reassign"), 2);
  });
  it("finds implied eval in timers and new Function", () => {
    assert.equal(count("setInterval('tick()', 100);\nconst f = new Function('return 1');", "use-of-eval"), 2);
  });
  it("suggests the closest declared name for a typo", () => {
    const result = analyze("const total = 1;\nconsole.log(totl);");
    assert.ok(result.ok);
    const finding = result.findings.find((item) => item.ruleId === "undeclared-variable");
    assert.match(finding?.message ?? "", /total/);
  });
  it("respects custom thresholds", () => {
    const settings = { ...defaultSettings, maxLineLength: 20 };
    const result = analyze("const short = 'this is longer than twenty';", { settings });
    assert.ok(result.ok && result.findings.some((finding) => finding.ruleId === "lengthy-lines"));
  });
  it("can switch rules off", () => {
    const settings = { ...defaultSettings, disabled: ["loose-equality" as const] };
    const result = analyze("if (a == b) {}", { settings });
    assert.ok(result.ok && !result.findings.some((finding) => finding.ruleId === "loose-equality"));
  });
  it("reports syntax errors with a line number", () => {
    const result = analyze("function (\n");
    assert.equal(result.ok, false);
    assert.ok(!result.ok && result.error.line >= 1);
  });
});

describe("fixes", () => {
  it("keeps the meaning of == null", async () => {
    const { code } = await fixAll("if (value == null) {}");
    assert.match(code, /value === null \|\| value === undefined/);
  });
  it("adds braces on their own lines when the body is on its own line", async () => {
    const { code } = await fixAll("if (ok)\n  run();\n");
    assert.equal(code, "if (ok) {\n  run();\n}\n");
  });
  it("turns a while assignment into a for loop", async () => {
    const { code } = await fixAll("let m;\nwhile ((m = re.exec(s)) !== null) { use(m); }");
    assert.match(code, /for \(m = re\.exec\(s\); m !== null; m = re\.exec\(s\)\)/);
  });
  it("wraps lengthy lines with Prettier, keeping single quotes", async () => {
    const line = `const result = compute('alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta');`;
    const { code } = await fixAll(line);
    assert.ok(code.split("\n").every((text) => text.length <= 100));
    assert.match(code, /'alpha'/);
  });
});

describe("fix details", () => {
  it("doesn't extract a render method that a subclass still calls", () => {
    const code = `class Card extends React.Component {
  renderTitle() {
    return <h2>{this.props.title}</h2>;
  }
  render() {
    return <div>{this.renderTitle()}</div>;
  }
}
class ProfileCard extends Card {
  render() {
    return <section>{this.renderTitle()}</section>;
  }
}`;
    const result = analyze(code);
    assert.ok(result.ok);
    const finding = result.findings.find((item) => item.ruleId === "jsx-outside-render");
    assert.ok(finding && !finding.fix);
  });
  it("leaves {} when the last copied prop leaves the initial state", async () => {
    const code = `class Hello extends React.Component {
  constructor(props) {
    super(props);
    this.state = { name: props.name };
  }
  render() {
    return <p>{this.state.name}</p>;
  }
}`;
    const { code: fixed } = await fixAll(code);
    assert.match(fixed, /this\.state = \{\};/);
    assert.match(fixed, /this\.props\.name/);
  });
  it("turns `let x;` + `if (x = ...)` into a const", async () => {
    const { code } = await fixAll("function f(list) {\n  let item;\n  if (item = list.find(Boolean)) {\n    use(item);\n  }\n}\n");
    assert.equal(code, "function f(list) {\n  const item = list.find(Boolean);\n  if (item) {\n    use(item);\n  }\n}\n");
  });
  it("makes the original let a const once the reassignment gets its own name", async () => {
    const { code } = await fixAll("function f(n) {\n  let total = n * 2;\n  total = `Total: ${total}`;\n  return total;\n}\n");
    assert.match(code, /const total = n \* 2;/);
    assert.match(code, /const totalText = `Total: \$\{total\}`;/);
  });
  it("puts a one-line body on its own line inside the new braces", async () => {
    const { code } = await fixAll("if (ok) run(); else stop();\n");
    assert.equal(code, "if (ok) {\n  run();\n} else {\n  stop();\n}\n");
  });
  it("adds parentheses for == null only where they're needed", async () => {
    assert.equal((await fixAll("if (a == null) {\n}\n")).code, "if (a === null || a === undefined) {\n}\n");
    assert.match((await fixAll("const ok = ready && a != null;")).code, /ready && \(a !== null && a !== undefined\)/);
  });
  it("drops a flag reset that sits right next to setting another flag", async () => {
    const code = `function Save() {
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isFailed, setIsFailed] = useState(false);
  function save() {
    setIsSaving(true);
    api().then(() => {
      setIsSaving(false);
      setIsSaved(true);
    });
  }
  return <button onClick={save}>{isSaved ? "Saved" : isFailed ? "Failed" : "Save"}</button>;
}`;
    const { code: fixed } = await fixAll(code);
    assert.match(fixed, /api\(\)\.then\(\(\) => \{\n\s+setStatus\("saved"\);\n\s+\}\)/);
  });
  it("doesn't declare a counter that is read before it's set", async () => {
    const code = "function tick() {\n  count = count + 1;\n}\n";
    const result = analyze(code);
    assert.ok(result.ok);
    const finding = result.findings.find((item) => item.ruleId === "undeclared-variable");
    assert.ok(finding?.fix?.guess);
    assert.equal(await applyFix(code, finding!), "let count;\nfunction tick() {\n  count = count + 1;\n}\n");
    assert.equal((await fixAll(code)).code, code);
  });
  it("names the new state after the ref, avoiding names already in use", async () => {
    const code = `function Form() {
  const emailRef = useRef(null);
  function send() {
    const email = emailRef.current.value;
    post(email);
  }
  return <input ref={emailRef} onBlur={send} />;
}`;
    const { code: fixed } = await fixAll(code);
    assert.match(fixed, /const \[emailValue, setEmailValue\] = useState\(""\);/);
    assert.match(fixed, /const email = emailValue;/);
  });
});

describe("example files", () => {
  for (const sample of memberSamples) {
    it(`${sample.title} shows all five of its member's anti-patterns`, () => {
      const found = new Set(idsIn(sample.code, sample.fileName));
      const own = antiPatterns.filter((pattern) => pattern.owner === sample.owner).map((pattern) => pattern.id);
      assert.deepEqual(own.filter((id) => !found.has(id)), []);
    });
  }
  it("the mixed example has findings from every member", () => {
    const found = new Set(idsIn(tourSample.code, tourSample.fileName));
    const owners = new Set(antiPatterns.filter((pattern) => found.has(pattern.id)).map((pattern) => pattern.owner));
    assert.equal(owners.size, 4);
  });
  it("the clean example has no findings", () => {
    assert.deepEqual(idsIn(cleanSample.code, cleanSample.fileName), []);
  });
  it("Fix all keeps every example valid", async () => {
    for (const sample of samples) {
      const { code } = await fixAll(sample.code, { fileName: sample.fileName });
      assert.ok(parseCode(code, sample.fileName).ok, sample.id);
    }
  });
});
