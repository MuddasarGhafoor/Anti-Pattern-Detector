export const antiPatternIds = [
  // Muddasar Ali Ghafoor (Async)
  "async-function-no-await",
  "async-function-awaited-return",
  "loop-over-array-with-await",
  "promise-resolve-then",
  "executor-one-arg-used",
  // Nafeesa Mushtaq (React)
  "controlled-component",
  "state-not-affecting-ui",
  "propless-child-component",
  "child-with-object-or-array-prop",
  "child-with-function-prop",
  // Abeera (Security)
  "hard-coded-sensitive-information",
  "insecure-dom-manipulation",
  "unverified-cross-origin-communication",
  "unprotected-cookies",
  "logging-sensitive-information",
  // Muhammad Daniyal Aslam (Async and Security)
  "reaction-returns-promise",
  "custom-promisification",
  "explicit-promise-constructor",
  "json-injection",
  "weak-cryptography",
] as const;

export type AntiPatternId = (typeof antiPatternIds)[number];

export type Severity = "high" | "medium" | "low";

export type Category = "Async" | "React" | "Security";

export type AntiPattern = {
  id: AntiPatternId;
  name: string;
  owner: "muddasar" | "nafeesa" | "abeera" | "daniyal";
  category: Category;
  severity: Severity;
  /** One sentence for cards and results. */
  summary: string;
  /** Why it's a problem. */
  why: string;
  /** How this tool finds it, and what it leaves alone. */
  detection: string;
  /** The paper it comes from (see content/papers.ts). */
  paper: "drasync" | "reactor" | "security";
  /** What the paper calls it. */
  paperName: string;
  /** An example that has the anti-pattern. */
  example: string;
};

export const antiPatterns: AntiPattern[] = [
  // ───────────── Muddasar Ali Ghafoor · Async ─────────────
  {
    id: "async-function-no-await",
    name: "Async Function Without Await",
    owner: "muddasar",
    category: "Async",
    severity: "low",
    summary: "A function is marked `async` but never awaits anything.",
    why: "Every call to an async function creates a promise, and the caller has to wait for it even when the answer is already there. It also tells readers that the function does something slow when it doesn't.",
    detection:
      "Reports async functions with no `await` (or `for await`) of their own. Async generators and Next.js server actions are left out: those have to be async.",
    paper: "drasync",
    paperName: "asyncFunctionNoAwait",
    example: `async function getFullName(user) {
  return user.firstName + " " + user.lastName;
}

async function showProfile(user) {
  const name = await getFullName(user);
  await renderProfile(name);
}`,
  },
  {
    id: "async-function-awaited-return",
    name: "Awaited Return in Async Function",
    owner: "muddasar",
    category: "Async",
    severity: "low",
    summary: "An async function uses `return await` instead of returning the promise itself.",
    why: "The promise of an async function already follows the promise it returns. With `return await` the function first waits, takes the value out and then wraps it in a promise again, which costs an extra step on every call.",
    detection:
      "Reports `return await` in async functions and async arrow functions with an awaited expression as their body. Inside a try block it's allowed, because there the `await` lets the catch see the error.",
    paper: "drasync",
    paperName: "asyncFunctionAwaitedReturn",
    example: `async function loadUser(id) {
  const response = await fetch("/api/users/" + id);
  return await response.json();
}`,
  },
  {
    id: "loop-over-array-with-await",
    name: "Loop Over Array With Await",
    owner: "muddasar",
    category: "Async",
    severity: "high",
    summary: "A loop awaits each item before it starts the next one.",
    why: "Ten requests of 200 ms take two seconds one after the other, and about 200 ms together. When the rounds don't need each other's results, waiting in the loop only makes users wait longer.",
    detection:
      "Finds `for...of`, `for...in` and counting for loops over an array that `await` in their body. A loop is reported only when its rounds are independent: no `break` or `return`, no values carried from one round to the next, and no deliberate pause such as `sleep()`.",
    paper: "drasync",
    paperName: "loopOverArrayWithAwait",
    example: `async function loadProducts(ids) {
  const products = [];
  for (const id of ids) {
    const response = await fetch("/api/products/" + id);
    products.push(await response.json());
  }
  return products;
}`,
  },
  {
    id: "promise-resolve-then",
    name: "Promise.resolve().then()",
    owner: "muddasar",
    category: "Async",
    severity: "low",
    summary: "A value is wrapped in `Promise.resolve()` only to call `.then()` on it.",
    why: "It creates two promises to run a function on a value that is already there. The function also runs later than it has to, which makes the order of things harder to follow.",
    detection:
      "Reports `Promise.resolve(value).then(...)` when the value is known, a plain name or already a promise. Calls to unknown functions are left alone, because their result may or may not be a promise. So is `Promise.resolve().then(run);` on its own line, the usual way to run something a moment later.",
    paper: "drasync",
    paperName: "promiseResolveThen",
    example: `function getSettings(cache) {
  return Promise.resolve(cache.settings).then((settings) => {
    return parseSettings(settings);
  });
}`,
  },
  {
    id: "executor-one-arg-used",
    name: "Promise Executor With One Outcome",
    owner: "muddasar",
    category: "Async",
    severity: "medium",
    summary: "A new Promise only ever resolves, or only ever rejects.",
    why: "The Promise constructor is for code that can go both ways. With only one outcome it's a long way to write `Promise.resolve()` or `Promise.reject()`, and an error in a callback inside it can leave the promise waiting forever.",
    detection:
      "Finds `new Promise(...)` where only `resolve` or only `reject` is used: with a value, on every path of the function, in an async function or in the `.then()` of another promise. Timers and events are left out, as in the paper: they need the constructor.",
    paper: "drasync",
    paperName: "executorOneArgUsed",
    example: `function readTheme(storage) {
  return new Promise((resolve) => {
    const saved = storage.getItem("theme");
    resolve(saved ?? "light");
  });
}`,
  },

  // ───────────── Nafeesa Mushtaq · React ─────────────
  {
    id: "controlled-component",
    name: "Controlled Component",
    owner: "nafeesa",
    category: "React",
    severity: "medium",
    summary: "A field's text is kept in state although only event code reads it.",
    why: "Each key press changes the state, and each change renders the whole component again. The screen never shows the value anywhere else, so all those renders give the same result.",
    detection:
      "Finds state that is only used as the value of one input, textarea or select (or `checked` for a checkbox), set from its `onChange`, and read in event handlers. Fields that are shown elsewhere, checked while typing or drawn in a condition or list are left out.",
    paper: "reactor",
    paperName: "Controlled Component",
    example: `import { useState } from "react";

function NewsletterForm({ onSubscribe }) {
  const [email, setEmail] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    onSubscribe(email);
    setEmail("");
  }

  return (
    <form onSubmit={handleSubmit}>
      <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      <button type="submit">Subscribe</button>
    </form>
  );
}`,
  },
  {
    id: "state-not-affecting-ui",
    name: "State That Does Not Affect the UI",
    owner: "nafeesa",
    category: "React",
    severity: "medium",
    summary: "A value is kept in state, but nothing on screen depends on it.",
    why: "State is for things the component draws. Changing it always renders the component and its children again, even when the result can't be different.",
    detection:
      "Finds `useState` values that are only read in event handlers or effects, never while rendering or in a dependency list. The setter has to be called directly, not passed on.",
    paper: "reactor",
    paperName: "State Variable not Affecting UI",
    example: `import { useState } from "react";

function SaveButton({ onSave }) {
  const [clicks, setClicks] = useState(0);

  function handleClick() {
    onSave({ attempt: clicks });
    setClicks(clicks + 1);
  }

  return <button onClick={handleClick}>Save</button>;
}`,
  },
  {
    id: "propless-child-component",
    name: "Propless Child Component",
    owner: "nafeesa",
    category: "React",
    severity: "medium",
    summary: "A child without props renders again whenever its parent does.",
    why: "React renders all children of a component again when it renders, unless it's told not to. A child without props gets nothing new from its parent, so that work is always wasted.",
    detection:
      "Finds components without parameters that are drawn, without props or children, by another component in the file that has props or hooks. Components already wrapped in `memo` are left out.",
    paper: "reactor",
    paperName: "Propless Child Component",
    example: `import { useState } from "react";

function ShippingInfo() {
  return <p>Orders ship within two working days.</p>;
}

export default function Checkout() {
  const [quantity, setQuantity] = useState(1);
  return (
    <section>
      <button onClick={() => setQuantity(quantity + 1)}>Quantity: {quantity}</button>
      <ShippingInfo />
    </section>
  );
}`,
  },
  {
    id: "child-with-object-or-array-prop",
    name: "Child With Object or Array Prop",
    owner: "nafeesa",
    category: "React",
    severity: "medium",
    summary: "A child gets one part of an object or array in state, and renders again when any part changes.",
    why: "Changing one item means giving React a new array, so the parent renders and all its items with it. In a list of 100 rows, ticking one row draws the other 99 again.",
    detection:
      "Finds components in the file that get `state.part`, `state[index]` or an item of `state.map()` as a prop. When another prop is new on every render (like an object or text between the tags) `memo` can't help, so those are left out.",
    paper: "reactor",
    paperName: "Child Component with Object or Array Element Prop",
    example: `import { useState } from "react";

function ScoreRow({ player }) {
  return <li>{player.name}: {player.score}</li>;
}

export default function Scoreboard({ initialPlayers }) {
  const [players, setPlayers] = useState(initialPlayers);
  const addPlayer = () => setPlayers([...players, { id: players.length, name: "New player", score: 0 }]);
  return (
    <div>
      <ul>
        {players.map((player) => <ScoreRow key={player.id} player={player} />)}
      </ul>
      <button onClick={addPlayer}>Add player</button>
    </div>
  );
}`,
  },
  {
    id: "child-with-function-prop",
    name: "Child With Function Prop",
    owner: "nafeesa",
    category: "React",
    severity: "medium",
    summary: "A child gets a function that the parent creates again on every render.",
    why: "Two functions with the same code are still two different values. The child sees a changed prop each time, so it renders again even when it's wrapped in `memo`.",
    detection:
      "Finds components in the file that get a function made in their parent, or a state setter. Functions that depend on values `useCallback` can't keep, and functions made inside a list, are left out.",
    paper: "reactor",
    paperName: "Child Component with Function Prop",
    example: `import { useState } from "react";

function ResetButton({ onReset }) {
  return <button onClick={onReset}>Reset</button>;
}

export default function Counter({ start }) {
  const [count, setCount] = useState(start);
  const handleReset = () => setCount(start);
  return (
    <div>
      <button onClick={() => setCount(count + 1)}>{count}</button>
      <ResetButton onReset={handleReset} />
    </div>
  );
}`,
  },

  // ───────────── Abeera · Security ─────────────
  {
    id: "hard-coded-sensitive-information",
    name: "Hard-coded Sensitive Information",
    owner: "abeera",
    category: "Security",
    severity: "high",
    summary: "A password, key or token is written in the code.",
    why: "Everyone who can read the code can use it, and it stays in the Git history after it's removed. Bots search public repositories for exactly this.",
    detection:
      "Looks for text given to names like `password`, `secret`, `apiKey` or `token`, for addresses with a user name and password in them, and for keys with a known format (AWS, Stripe, GitHub, Google and others). Labels, messages and placeholder words are left out.",
    paper: "security",
    paperName: "Hard-coded Sensitive Information",
    example: `const dbConfig = {
  host: "localhost",
  user: "shop_admin",
  password: "Winter#2024",
};

const stripe = createStripe({ apiKey: "live_9f2c71b0aa34" });`,
  },
  {
    id: "insecure-dom-manipulation",
    name: "Insecure DOM Manipulation",
    owner: "abeera",
    category: "Security",
    severity: "high",
    summary: "A value is put in the page as HTML, with `innerHTML` or `document.write()`.",
    why: "If the value comes from a user and contains a script, the browser runs it for everyone who opens the page. This is cross-site scripting (XSS), one of the most common ways websites are attacked.",
    detection:
      "Reports `innerHTML`, `outerHTML`, `insertAdjacentHTML()`, `document.write()` and React's `dangerouslySetInnerHTML` when they get a value that isn't fixed text. It follows variables, lists and helper functions to see which values end up in the HTML. Values that go through a sanitize or escape function are left out.",
    paper: "security",
    paperName: "Insecure DOM Manipulation",
    example: `function showGreeting(user) {
  document.querySelector("#name").innerHTML = user.name;
}

function showComment(list, comment) {
  list.insertAdjacentHTML("beforeend", \`<li><b>\${comment.author}</b> \${comment.text}</li>\`);
}`,
  },
  {
    id: "unverified-cross-origin-communication",
    name: "Unverified Cross-Origin Communication",
    owner: "abeera",
    category: "Security",
    severity: "high",
    summary: "A window message is sent to any site, or accepted from any site.",
    why: "With `\"*\"` as the target, whatever page is open in the other window can read the message. And a listener that doesn't check the sender follows orders from any page that has a link to this window.",
    detection:
      "Reports `postMessage()` with `\"*\"` as the target origin, and message listeners on window that never look at the origin or source of the event.",
    paper: "security",
    paperName: "Unverified Cross-Origin Communications",
    example: `const popup = window.open("https://pay.example.com/checkout");

function sendOrder(order) {
  popup.postMessage(order, "*");
}

window.addEventListener("message", (event) => {
  updateOrder(event.data);
});`,
  },
  {
    id: "unprotected-cookies",
    name: "Unprotected Cookies",
    owner: "abeera",
    category: "Security",
    severity: "medium",
    summary: "A cookie is set without the `Secure` flag.",
    why: "Without the flag the browser also sends the cookie over plain HTTP. Someone on the same Wi-Fi can then read it, and with a session cookie they are logged in as that user.",
    detection:
      "Checks `document.cookie`, Set-Cookie headers, Express cookies and sessions, js-cookie and Next.js cookies. Deleting a cookie is left out, and so are options that come from somewhere the tool can't see.",
    paper: "security",
    paperName: "Unprotected Cookies",
    example: `function rememberTheme(theme) {
  document.cookie = \`theme=\${theme}; path=/; max-age=31536000\`;
}

function startSession(res, sessionId) {
  res.cookie("sid", sessionId, { httpOnly: true });
}`,
  },
  {
    id: "logging-sensitive-information",
    name: "Logging Sensitive Information",
    owner: "abeera",
    category: "Security",
    severity: "high",
    summary: "A password, token or card number is written to the log.",
    why: "Logs are copied to other services, kept for months and read by many people. A password in a log is a password that has leaked, however well the database is protected.",
    detection:
      "Looks at what goes into console and logger calls, also inside templates, objects and `JSON.stringify()`, for names like `password`, `token`, `secret` or `cardNumber`. Things that don't show the value, like `password.length` or `hash(password)`, are left out.",
    paper: "security",
    paperName: "Logging Sensitive Information",
    example: `function login(email, password) {
  console.log("Login attempt", { email, password });
  const token = createToken(email);
  console.log(\`New token for \${email}: \${token}\`);
  return token;
}`,
  },

  // ───────────── Muhammad Daniyal Aslam · Async and Security ─────────────
  {
    id: "reaction-returns-promise",
    name: "Reaction Returns a Promise",
    owner: "daniyal",
    category: "Async",
    severity: "low",
    summary: "A `.then()` or `.catch()` callback returns `Promise.resolve()` or `Promise.reject()`.",
    why: "Whatever a callback returns is wrapped in a promise anyway. Wrapping it by hand creates one more promise and one more step before the next `.then()` runs.",
    detection:
      "Looks at everything a `.then()` or `.catch()` callback returns, also in conditions. `Promise.reject()` in a try block is left out, because a `throw` there would end up in its own catch.",
    paper: "drasync",
    paperName: "reactionReturnsPromise",
    example: `function loadOrders(api) {
  return api
    .get("/orders")
    .then((response) => {
      if (!response.ok) return Promise.reject(new Error("Could not load the orders"));
      return Promise.resolve(response.data);
    });
}`,
  },
  {
    id: "custom-promisification",
    name: "Custom Promisification",
    owner: "daniyal",
    category: "Async",
    severity: "medium",
    summary: "A callback function is turned into a promise by hand.",
    why: "It's the same eight lines every time, and it's easy to forget the `reject` or to keep running after an error. Node.js has a tested function for it.",
    detection:
      "Finds `new Promise(...)` around a call with an error-first callback that rejects with the error and resolves with the result. Functions that work differently with promisify (like exec) are left out, and so is code for the browser.",
    paper: "drasync",
    paperName: "customPromisification",
    example: `import fs from "node:fs";

function readConfig(path) {
  return new Promise((resolve, reject) => {
    fs.readFile(path, "utf8", (error, text) => {
      if (error) return reject(error);
      resolve(JSON.parse(text));
    });
  });
}`,
  },
  {
    id: "explicit-promise-constructor",
    name: "Explicit Promise Constructor",
    owner: "daniyal",
    category: "Async",
    severity: "medium",
    summary: "A new Promise is wrapped around code that already gives a promise.",
    why: "The extra promise only repeats what the inner one says. If one `reject` is forgotten, an error disappears and the caller waits forever.",
    detection:
      "Finds `new Promise(...)` that is resolved and rejected from the `.then()` and `.catch()` of another promise, or from an async function.",
    paper: "drasync",
    paperName: "explicitPromiseConstructor",
    example: `function loadCart(userId) {
  return new Promise((resolve, reject) => {
    fetch("/api/carts/" + userId)
      .then((response) => resolve(response.json()))
      .catch((error) => reject(error));
  });
}`,
  },
  {
    id: "json-injection",
    name: "JSON Injection",
    owner: "daniyal",
    category: "Security",
    severity: "high",
    summary: "JSON is put together from pieces of text, or read with `eval()`.",
    why: "A quote in a user name is enough to add fields to the data, like `\"admin\": true`. And `eval()` doesn't read data, it runs it: code in the text runs with all the rights of the page.",
    detection:
      "Puts the pieces of a text back together and checks if they form a JSON object with values in it. Also reports `eval()` and `new Function()` used to read JSON.",
    paper: "security",
    paperName: "JSON Injection",
    example: `function saveProfile(user) {
  const body = '{"name": "' + user.name + '", "age": ' + user.age + "}";
  return send("/api/profile", body);
}

function readReply(reply) {
  return eval("(" + reply + ")");
}`,
  },
  {
    id: "weak-cryptography",
    name: "Use of Weak Cryptography",
    owner: "daniyal",
    category: "Security",
    severity: "high",
    summary: "The code uses an algorithm that can be broken, like MD5, SHA-1 or DES.",
    why: "Two files with the same MD5 or SHA-1 can be made on purpose, and DES keys can be guessed in a day. Data that looks protected isn't.",
    detection:
      "Checks the names given to Node's crypto functions, the browser's `crypto.subtle` and CryptoJS, the md5 and sha1 packages, and the length of RSA keys. Ciphers without an IV (such as AES in ECB mode) aren't checked.",
    paper: "security",
    paperName: "Use of Weak Cryptography",
    example: `import { createHash, generateKeyPairSync } from "node:crypto";

export function fingerprint(file) {
  return createHash("md5").update(file).digest("hex");
}

export const keys = generateKeyPairSync("rsa", { modulusLength: 1024 });`,
  },
];

export const antiPatternById = Object.fromEntries(antiPatterns.map((pattern) => [pattern.id, pattern])) as Record<
  AntiPatternId,
  AntiPattern
>;

export const severityLabel: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };
