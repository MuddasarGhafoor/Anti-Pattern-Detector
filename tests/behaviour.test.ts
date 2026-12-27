import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, it } from "node:test";
import { fixAll } from "@/lib/detector/analyze";
import { idsIn } from "./helpers";

/**
 * Runs code before and after Fix all, and compares what comes out. `run` in the code gets the
 * input and returns (a promise of) the answer.
 */
type Outcome = { value?: unknown; error?: string; log: unknown[] };

async function outcome(code: string, input: unknown): Promise<Outcome> {
  const log: unknown[] = [];
  const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 1));
  const lateError = (message: string) => new Promise((_, reject) => setTimeout(() => reject(new Error(message)), 1));
  const script = code.replace(/^import \{ (\w+) \} from "(.+)";$/gm, 'const { $1 } = require("$2");');
  const run = new Function("later", "lateError", "log", "require", `${script}\nreturn run;`)(later, lateError, (item: unknown) => log.push(item), createRequire(import.meta.url));
  try {
    return { value: await run(input), log };
  } catch (error) {
    return { error: (error as Error).message ?? String(error), log };
  }
}

function same(title: string, code: string, inputs: unknown[], options: { finds: string[] }) {
  it(title, async () => {
    assert.deepEqual(idsIn(code), options.finds);
    const fixed = fixAll(code).code;
    assert.deepEqual(idsIn(fixed), []);
    for (const input of inputs) assert.deepEqual(await outcome(fixed, input), await outcome(code, input), `input ${JSON.stringify(input)}\n${fixed}`);
  });
}

describe("the fixed code does the same", () => {
  same(
    "loops that fill an array keep the order",
    `async function run(items) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const value = await later(items[i]);
    out.push(value * 2 + i);
  }
  return out;
}`,
    [[], [3, 1, 2]],
    { finds: ["loop-over-array-with-await"] },
  );
  same(
    "loops with continue, over the entries of an object",
    `async function run(sizes) {
  const total = {};
  for (const [name, size] of Object.entries(sizes)) {
    if (size === 0) continue;
    total[name] = await later(size + 1);
  }
  return total;
}`,
    [{}, { a: 1, b: 0, c: 4 }],
    { finds: ["loop-over-array-with-await"] },
  );
  same(
    "async functions whose result is chained",
    `async function check(value) {
  if (value < 0) throw new Error("negative");
  if (value === 0) return;
  log(value);
}
function run(value) {
  return check(value).then(() => "fine").catch((error) => error.message);
}`,
    [-1, 0, 5],
    { finds: ["async-function-no-await"] },
  );
  same("return await", `async function run(value) {\n  const next = await later(value);\n  return await later(next + 1);\n}`, [1], { finds: ["async-function-awaited-return"] });
  same(
    "Promise.resolve().then() with an error that is caught",
    `function run(text) {
  return Promise.resolve(text).then((value) => JSON.parse(value)).catch(() => "not JSON");
}`,
    ['{"a":1}', "{"],
    { finds: ["promise-resolve-then"] },
  );
  same(
    "executors with one outcome and several paths",
    `function run(value) {
  return new Promise((resolve) => {
    if (value > 10) return resolve("big");
    const half = value / 2;
    resolve(half);
  });
}`,
    [4, 20],
    { finds: ["executor-one-arg-used"] },
  );
  same(
    "callbacks that return Promise.resolve() and Promise.reject()",
    `function run(value) {
  return later(value).then((n) => {
    if (n < 0) return Promise.reject(new Error("negative"));
    return Promise.resolve({ n });
  });
}`,
    [-1, 2],
    { finds: ["reaction-returns-promise", "reaction-returns-promise"] },
  );
  same(
    "a promise wrapped in new Promise()",
    `function run(value) {
  return new Promise((resolve, reject) => {
    later(value)
      .then((n) => (n < 0 ? lateError("late") : n))
      .then((n) => {
        const twice = n * 2;
        resolve(twice);
      })
      .catch((error) => reject(new Error("wrapped " + error.message)));
  });
}`,
    [-1, 4],
    { finds: ["explicit-promise-constructor"] },
  );
  same(
    "async executors with try and catch",
    `function run(value) {
  return new Promise(async (resolve, reject) => {
    try {
      const n = await later(value);
      if (n < 0) return reject(new Error("negative"));
      resolve(n + 1);
    } catch (error) {
      reject(error);
    }
  });
}`,
    [-1, 2],
    { finds: ["explicit-promise-constructor"] },
  );
  same(
    "callbacks turned into promises by hand",
    `const store = {
  prefix: "#",
  get(key, done) {
    setTimeout(() => (key ? done(null, { name: this.prefix + key }) : done(new Error("no key"))), 1);
  },
};
function run(key) {
  return new Promise((resolve, reject) => {
    store.get(key, (error, item) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(item.name);
    });
  });
}`,
    ["", "a"],
    { finds: ["custom-promisification"] },
  );
  same(
    "JSON by hand, for values without quotes",
    'function run({ id, name, tags }) {\n  return JSON.parse(`{"id": ${id}, "name": "${name}", "note": "Hi ${name}!", "tags": ${JSON.stringify(tags)}}`);\n}',
    [{ id: 3, name: "Sam", tags: ["a", "b"] }],
    { finds: ["json-injection"] },
  );
});

describe("code that a fix would change is left alone", () => {
  it("a reject() that the .catch() below would see after the fix", async () => {
    const code = `function run(value) {
  return new Promise((resolve, reject) => {
    later(value)
      .then((n) => (n === 0 ? reject(new Error("zero")) : resolve(n)))
      .catch((error) => reject(new Error("wrapped " + error.message)));
  });
}`;
    assert.equal((await outcome(code, 0)).error, "zero");
    assert.deepEqual(idsIn(code), []);
  });
});

describe("the fixed code is safer", () => {
  it("escapes quotes in JSON", async () => {
    const code = `function run(name) {\n  return '{"role": "user", "name": "' + name + '"}';\n}`;
    const attack = 'x", "role": "admin';
    assert.equal(JSON.parse((await outcome(code, attack)).value as string).role, "admin");
    assert.deepEqual(JSON.parse((await outcome(fixAll(code).code, attack)).value as string), { role: "user", name: attack });
  });

  it("escapes HTML in templates", async () => {
    const code = "function run(name) {\n  const box = {};\n  box.innerHTML = `<b>${name}</b>`;\n  return box.innerHTML;\n}";
    const attack = `<img src=x onerror="alert('hi')">`;
    const { value } = await outcome(fixAll(code).code, attack);
    assert.equal(value, "<b>&#60;img src=x onerror=&#34;alert(&#39;hi&#39;)&#34;&#62;</b>");
  });

  it("makes SHA-256 hashes and working AES ciphers", async () => {
    const hash = `import { createHash } from "node:crypto";\nfunction run(text) {\n  return createHash("md5").update(text).digest("hex");\n}`;
    assert.equal(((await outcome(fixAll(hash).code, "a")).value as string).length, 64);
    const cipher = `import { randomBytes } from "node:crypto";\nimport { createCipheriv } from "node:crypto";\nfunction run(text) {\n  const key = randomBytes(8);\n  const iv = randomBytes(8);\n  const cipher = createCipheriv("des-cbc", key, iv);\n  return cipher.update(text, "utf8", "hex") + cipher.final("hex");\n}`;
    const { value, error } = await outcome(fixAll(cipher).code, "hello");
    assert.equal(error, undefined);
    assert.equal((value as string).length, 32);
  });

  it("runs independent rounds together", async () => {
    const code = `let open = 0;\nlet most = 0;\nasync function work(item) {\n  open += 1;\n  most = Math.max(most, open);\n  await later(item);\n  open -= 1;\n}\nasync function run(items) {\n  for (const item of items) {\n    await work(item);\n  }\n  return most;\n}`;
    assert.equal((await outcome(code, [1, 2, 3])).value, 1);
    assert.equal((await outcome(fixAll(code).code, [1, 2, 3])).value, 3);
  });
});
