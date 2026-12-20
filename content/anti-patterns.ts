export const antiPatternIds = [
  // Muddasar Ali Ghafoor (JavaScript)
  "variable-reassign",
  "assignment-in-condition",
  "this-assign",
  "extra-bind",
  "lengthy-lines",
  // Nafeesa Mushtaq (React)
  "force-update",
  "props-in-initial-state",
  "uncontrolled-components",
  "jsx-outside-render",
  "inheritance-instead-of-composition",
  // Abeera (React)
  "direct-dom-manipulation",
  "too-many-props",
  "large-component",
  "large-file",
  "multiple-booleans-for-state",
  // Muhammad Daniyal Aslam (JavaScript)
  "use-of-eval",
  "loose-equality",
  "undeclared-variable",
  "use-before-define",
  "missing-curly-braces",
] as const;

export type AntiPatternId = (typeof antiPatternIds)[number];

export type Severity = "high" | "medium" | "low";

export type AntiPattern = {
  id: AntiPatternId;
  name: string;
  owner: "muddasar" | "nafeesa" | "abeera" | "daniyal";
  category: "JavaScript" | "React";
  severity: Severity;
  /** One sentence for cards and results. */
  summary: string;
  /** Why it's a problem. */
  why: string;
  /** How this tool finds it. */
  detection: string;
  /** How to fix it by hand. */
  fix: string;
  /** What the automatic fix does, or null when it has to be fixed by hand. */
  autoFix: string | null;
  /** Where the definition comes from. */
  source: string;
  bad: string;
  good: string;
};

const saboury = "Saboury et al., “An Empirical Study of Code Smells in JavaScript Projects” (SANER 2017)";
const reactSniffer = "Ferreira & Valente, “Detecting Code Smells in React-based Web Apps” (IST 2023), ReactSniffer";

export const antiPatterns: AntiPattern[] = [
  // ───────────── Muddasar Ali Ghafoor · JavaScript ─────────────
  {
    id: "variable-reassign",
    name: "Variable Re-assign",
    owner: "muddasar",
    category: "JavaScript",
    severity: "medium",
    summary: "One variable is reused in the same scope to hold different things.",
    why: "When a name holds a number on one line and a string a few lines later, readers can't trust what it means at any point. Reassigning a parameter also hides the value that was passed in, which makes debugging harder.",
    detection:
      "Uses Babel's scope analysis to find every binding that is written more than once. It flags reassigned function parameters, variables redeclared with var, and variables that switch to a different kind of value (for example a number, then a string). Loop counters and += style updates are allowed.",
    fix: "Give each value its own well-named const. Keep parameters read-only and put the adjusted value in a new variable.",
    autoFix: "Creates a new const for the new value and renames the later uses, when every later use is in the same block.",
    source: saboury,
    bad: `function formatPrice(price) {
  price = Number(price);
  let label = 0;
  label = "Rs " + price.toFixed(2);
  return label;
}`,
    good: `function formatPrice(price) {
  const amount = Number(price);
  const label = "Rs " + amount.toFixed(2);
  return label;
}`,
  },
  {
    id: "assignment-in-condition",
    name: "Assignment in Conditional Statement",
    owner: "muddasar",
    category: "JavaScript",
    severity: "high",
    summary: "An = inside an if, while or ternary condition assigns instead of comparing.",
    why: "if (x = 5) is almost always a typo for x === 5: it sets x and is always true. Even when the assignment is intended, it hides a side effect inside a condition, where nobody expects one.",
    detection:
      "Looks at the test of every if, while, do...while, for and ternary and reports assignment expressions inside it (ignoring nested functions). Same idea as ESLint's no-cond-assign.",
    fix: "Use === to compare. If you really meant to assign, do it on its own line before the condition.",
    autoFix: "Turns = into === when the right side is a literal; otherwise moves the assignment out of the if, or rewrites the while as a for loop.",
    source: `${saboury}; ESLint no-cond-assign`,
    bad: `function checkRole(user) {
  if (user.role = "admin") {
    return "Full access";
  }
  return "Read only";
}`,
    good: `function checkRole(user) {
  if (user.role === "admin") {
    return "Full access";
  }
  return "Read only";
}`,
  },
  {
    id: "this-assign",
    name: "This-Assign",
    owner: "muddasar",
    category: "JavaScript",
    severity: "low",
    summary: "this is saved in a variable like self or that so callbacks can reach it.",
    why: "var self = this was a workaround from before arrow functions. It adds a second name for the same object, and it's easy to mix up this and self inside the callback.",
    detection: "Reports variables initialised with this and assignments of this to a plain variable.",
    fix: "Use an arrow function for the callback: it keeps the outer this automatically.",
    autoFix: "Turns the callbacks into arrow functions, replaces self with this and removes the alias (when the callbacks don't need their own this or arguments).",
    source: `${saboury}; ESLint consistent-this`,
    bad: `function Timer() {
  this.seconds = 0;
  var self = this;
  setInterval(function () {
    self.seconds++;
  }, 1000);
}`,
    good: `function Timer() {
  this.seconds = 0;
  setInterval(() => {
    this.seconds++;
  }, 1000);
}`,
  },
  {
    id: "extra-bind",
    name: "Extra Bind",
    owner: "muddasar",
    category: "JavaScript",
    severity: "low",
    summary: ".bind() is called on a function that doesn't use this, or can't be rebound.",
    why: "bind creates a new function on every call. If the function never reads this, or it's an arrow function that ignores bind, the call only adds overhead and suggests a dependency that isn't there.",
    detection:
      "Finds .bind(ctx) calls with only a context argument, follows the target to its function (inline, a named function, or a class method) and checks whether it reads this. Arrow functions are always reported. Same idea as ESLint's no-extra-bind.",
    fix: "Remove the .bind() call.",
    autoFix: "Removes .bind(...), or the whole this.x = this.x.bind(this) line in a constructor.",
    source: `${saboury}; ESLint no-extra-bind`,
    bad: `const logger = {
  prefix: "[app]",
  log: function (message) {
    console.log(message);
  }.bind(this),
};`,
    good: `const logger = {
  prefix: "[app]",
  log: function (message) {
    console.log(message);
  },
};`,
  },
  {
    id: "lengthy-lines",
    name: "Lengthy Lines",
    owner: "muddasar",
    category: "JavaScript",
    severity: "low",
    summary: "A line is longer than the line-length limit.",
    why: "Long lines force horizontal scrolling, hide code in side-by-side diffs and usually pack too much logic into one place.",
    detection:
      "Measures every line (tabs count as 4 columns) against the limit, 100 characters by default as in the Airbnb style guide. Lines containing a URL are skipped because URLs can't be split.",
    fix: "Break long calls, conditions and JSX attributes onto separate lines, or pull parts into named variables.",
    autoFix: "Reformats just that statement with Prettier at the line-length limit, keeping your quotes, semicolons and indentation.",
    source: `${saboury}; Airbnb JavaScript Style Guide (100 characters)`,
    bad: `const message = createNotification(currentUser.firstName, currentUser.lastName, "Your order has shipped", true);`,
    good: `const message = createNotification(
  currentUser.firstName,
  currentUser.lastName,
  "Your order has shipped",
  true,
);`,
  },

  // ───────────── Nafeesa Mushtaq · React ─────────────
  {
    id: "force-update",
    name: "Force Update",
    owner: "nafeesa",
    category: "React",
    severity: "high",
    summary: "The component forces a re-render instead of letting state changes drive it.",
    why: "forceUpdate(), dummy reducers and page reloads re-render without telling React what changed. It usually means data is kept somewhere React can't see, so the UI and the data drift apart.",
    detection:
      "Reports calls to forceUpdate(), location.reload(), useReducer with a reducer that only counts up or flips a flag, and useState whose value is ignored and whose setter is only used to re-render.",
    fix: "Keep the data that changes in state (useState / this.setState) and update it; React re-renders by itself.",
    autoFix: null,
    source: reactSniffer,
    bad: `import { Component } from "react";

class Cart extends Component {
  items = [];

  addItem(item) {
    this.items.push(item);
    this.forceUpdate();
  }

  render() {
    return <p>{this.items.length} items</p>;
  }
}`,
    good: `import { Component } from "react";

class Cart extends Component {
  state = { items: [] };

  addItem(item) {
    this.setState({ items: [...this.state.items, item] });
  }

  render() {
    return <p>{this.state.items.length} items</p>;
  }
}`,
  },
  {
    id: "props-in-initial-state",
    name: "Props in Initial State",
    owner: "nafeesa",
    category: "React",
    severity: "medium",
    summary: "State is initialised from a prop, so it goes stale when the prop changes.",
    why: "State is only initialised once. If the parent later passes a new value, the component keeps showing the old copy, and now there are two sources of truth for the same data.",
    detection:
      "In function components, reports useState(...) whose initial value reads a prop. In class components, reports this.state / state = { ... } entries that read props or this.props.",
    fix: "Read the prop directly. If the component really needs its own editable copy, name the prop initialX and reset the component with a key when it should start over.",
    autoFix: "When the state is never changed, removes it and uses the prop directly.",
    source: reactSniffer,
    bad: `import { useState } from "react";

function Greeting({ name }) {
  const [displayName] = useState(name);
  return <h2>Hello, {displayName}</h2>;
}`,
    good: `function Greeting({ name }) {
  return <h2>Hello, {name}</h2>;
}`,
  },
  {
    id: "uncontrolled-components",
    name: "Uncontrolled Components",
    owner: "nafeesa",
    category: "React",
    severity: "medium",
    summary: "A form field keeps its value in the DOM instead of in React state.",
    why: "When an input is read through a ref (or only given a defaultValue), React doesn't know its value. Validation, resetting and showing the value elsewhere all need extra DOM code.",
    detection:
      "Reports input, textarea and select elements that have a ref or a defaultValue / defaultChecked but no value / checked. File, submit, button, hidden and radio inputs are skipped.",
    fix: "Store the value in state and pass value plus onChange to the field.",
    autoFix: "Adds a useState for the field, passes value and onChange, and replaces ref.current.value with the state (imports useState if needed).",
    source: reactSniffer,
    bad: `import { useRef } from "react";

function Search({ onSearch }) {
  const queryRef = useRef(null);

  function submit() {
    onSearch(queryRef.current.value);
  }

  return (
    <div>
      <input ref={queryRef} />
      <button onClick={submit}>Search</button>
    </div>
  );
}`,
    good: `import { useState } from "react";

function Search({ onSearch }) {
  const [query, setQuery] = useState("");

  return (
    <div>
      <input value={query} onChange={(event) => setQuery(event.target.value)} />
      <button onClick={() => onSearch(query)}>Search</button>
    </div>
  );
}`,
  },
  {
    id: "jsx-outside-render",
    name: "JSX Outside the Render Method",
    owner: "nafeesa",
    category: "React",
    severity: "low",
    summary: "Markup is built in helper methods like renderHeader() instead of components.",
    why: "Splitting one component's markup across helper methods makes it harder to follow, can't be reused elsewhere, and re-creates everything on every render. Small components are clearer and can be optimised.",
    detection:
      "In class components, reports methods other than render() that return JSX. In function components, reports inner functions that return JSX.",
    fix: "Move the helper into its own component and pass what it needs as props.",
    autoFix: "Extracts the helper into a new component above, turns this.props / this.state reads and outer variables into props, and replaces the calls with the new element.",
    source: reactSniffer,
    bad: `import { Component } from "react";

class Dashboard extends Component {
  renderHeader() {
    return <h1>{this.props.title}</h1>;
  }

  render() {
    return <main>{this.renderHeader()}</main>;
  }
}`,
    good: `import { Component } from "react";

function Header({ title }) {
  return <h1>{title}</h1>;
}

class Dashboard extends Component {
  render() {
    return (
      <main>
        <Header title={this.props.title} />
      </main>
    );
  }
}`,
  },
  {
    id: "inheritance-instead-of-composition",
    name: "Inheritance Instead of Composition",
    owner: "nafeesa",
    category: "React",
    severity: "medium",
    summary: "A component extends another component to reuse its code.",
    why: "React components are meant to be combined, not subclassed. Inheritance couples the child to the parent's internals, so a change in the base breaks every subclass. React's own docs recommend composition instead.",
    detection: "Reports class components that extend something other than React.Component or React.PureComponent.",
    fix: "Share behaviour through props, children or a custom hook, and render the shared piece inside the new component.",
    autoFix: null,
    source: reactSniffer,
    bad: `import { Component } from "react";

class Button extends Component {
  render() {
    return <button className="btn">{this.props.label}</button>;
  }
}

class DangerButton extends Button {
  render() {
    return <button className="btn danger">{this.props.label}</button>;
  }
}`,
    good: `function Button({ label, variant = "default" }) {
  return <button className={"btn " + variant}>{label}</button>;
}

function DangerButton({ label }) {
  return <Button label={label} variant="danger" />;
}`,
  },

  // ───────────── Abeera · React ─────────────
  {
    id: "direct-dom-manipulation",
    name: "Direct DOM Manipulation",
    owner: "abeera",
    category: "React",
    severity: "high",
    summary: "The code changes the page directly instead of letting React render it.",
    why: "React keeps its own picture of the page. Editing the DOM with getElementById, innerHTML or element.style behind its back means the next render can undo the change or clash with it, and innerHTML can open XSS holes.",
    detection:
      "In React code, reports document queries (getElementById, querySelector, ...), DOM-changing calls (appendChild, setAttribute, classList.add, ...) and assignments to innerHTML, textContent, className, style and DOM values.",
    fix: "Keep what changes in state and render it. Use a ref only for things React can't do, like focusing an input.",
    autoFix: null,
    source: reactSniffer,
    bad: `import { useEffect } from "react";

function Welcome({ user }) {
  useEffect(() => {
    document.getElementById("greeting").innerHTML = "Hi " + user.name;
  }, [user]);

  return <p id="greeting" />;
}`,
    good: `function Welcome({ user }) {
  return <p>Hi {user.name}</p>;
}`,
  },
  {
    id: "too-many-props",
    name: "Too Many Props",
    owner: "abeera",
    category: "React",
    severity: "medium",
    summary: "A component takes (or is given) more props than the limit.",
    why: "A long prop list usually means the component does several jobs. It's hard to use correctly, every caller has to pass everything, and small changes ripple through many files.",
    detection:
      "Counts the distinct props each component reads (destructured, props.x or this.props.x) and the props passed to each component element. The limit is 13, ReactSniffer's empirical threshold.",
    fix: "Group related props into objects (user, address), or split the component into smaller ones.",
    autoFix: null,
    source: reactSniffer,
    bad: `function ProfileCard({
  firstName, lastName, email, phone, avatar,
  street, city, country, zip,
  company, role, team, manager, joinedAt,
}) {
  return (
    <section>
      <h3>{firstName} {lastName}</h3>
      <p>{email} · {phone}</p>
      <img src={avatar} alt="" />
      <p>{street}, {city}, {country} {zip}</p>
      <p>{role} at {company}, {team} team (manager: {manager}) since {joinedAt}</p>
    </section>
  );
}`,
    good: `function ProfileCard({ person, address, job }) {
  return (
    <section>
      <h3>{person.firstName} {person.lastName}</h3>
      <ContactLine person={person} />
      <AddressLine address={address} />
      <JobLine job={job} />
    </section>
  );
}`,
  },
  {
    id: "large-component",
    name: "Large Component",
    owner: "abeera",
    category: "React",
    severity: "medium",
    summary: "A component has too many lines or too many methods.",
    why: "Big components mix data loading, logic and markup. They're hard to read, test and reuse, and every change risks breaking something unrelated.",
    detection:
      "Measures each component's lines (limit 128) and its methods or inner handler functions (limit 4), using ReactSniffer's empirical thresholds.",
    fix: "Split it into smaller components and move logic into custom hooks or plain functions.",
    autoFix: null,
    source: reactSniffer,
    bad: `import { useState } from "react";

function TodoPage() {
  const [todos, setTodos] = useState([]);
  const [text, setText] = useState("");

  function addTodo() {
    setTodos([...todos, { text, done: false }]);
    setText("");
  }
  function toggleTodo(index) {
    setTodos(todos.map((t, i) => (i === index ? { ...t, done: !t.done } : t)));
  }
  function removeTodo(index) {
    setTodos(todos.filter((_, i) => i !== index));
  }
  function clearDone() {
    setTodos(todos.filter((t) => !t.done));
  }
  function markAll() {
    setTodos(todos.map((t) => ({ ...t, done: true })));
  }

  return (
    <TodoView
      todos={todos}
      text={text}
      onText={setText}
      onAdd={addTodo}
      onToggle={toggleTodo}
      onRemove={removeTodo}
      onClearDone={clearDone}
      onMarkAll={markAll}
    />
  );
}`,
    good: `function TodoPage() {
  const { todos, actions } = useTodos();
  return <TodoView todos={todos} actions={actions} />;
}`,
  },
  {
    id: "large-file",
    name: "Large File",
    owner: "abeera",
    category: "React",
    severity: "low",
    summary: "A file has too many lines, components or imports.",
    why: "Files with several components and hundreds of lines are hard to navigate, cause merge conflicts and hide what each part depends on.",
    detection:
      "Counts the file's lines (limit 218), components (limit 2) and imported names (limit 20), using ReactSniffer's empirical thresholds.",
    fix: "Give each component its own file and move shared helpers into separate modules.",
    autoFix: null,
    source: reactSniffer,
    bad: `export function Header() {
  return <header>Shop</header>;
}

export function ProductList({ products }) {
  return <ul>{products.map((p) => <li key={p.id}>{p.name}</li>)}</ul>;
}

export function Footer() {
  return <footer>© 2026</footer>;
}`,
    good: `// Header.jsx
export function Header() {
  return <header>Shop</header>;
}`,
  },
  {
    id: "multiple-booleans-for-state",
    name: "Multiple Booleans for State",
    owner: "abeera",
    category: "React",
    severity: "medium",
    summary: "Several boolean flags together describe one state (isLoading, isError, isSuccess).",
    why: "Separate flags can contradict each other: nothing stops isLoading and isError from both being true. A single status value can only be one thing at a time, which removes a whole class of bugs.",
    detection: "Counts boolean useState values in each function component (and boolean fields in class state) and reports more than 2.",
    fix: "Replace the flags with one status value, like \"idle\" | \"loading\" | \"error\" | \"success\".",
    autoFix: "Replaces the flags with one status state, rewrites the reads as status === \"...\" checks and the setters as setStatus(\"...\") (it assumes only one flag is true at a time).",
    source: "ReactSniffer 2 (Nunes, 2023); React docs, “Choosing the State Structure”",
    bad: `import { useState } from "react";

function SaveButton({ onSave }) {
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isFailed, setIsFailed] = useState(false);

  async function save() {
    setIsSaving(true);
    try {
      await onSave();
      setIsSaved(true);
    } catch {
      setIsFailed(true);
    }
    setIsSaving(false);
  }

  return (
    <button onClick={save} disabled={isSaving}>
      {isSaved ? "Saved" : isFailed ? "Retry" : "Save"}
    </button>
  );
}`,
    good: `import { useState } from "react";

function SaveButton({ onSave }) {
  const [status, setStatus] = useState("idle");

  async function save() {
    setStatus("saving");
    try {
      await onSave();
      setStatus("saved");
    } catch {
      setStatus("failed");
    }
  }

  const label = { saved: "Saved", failed: "Retry" }[status] ?? "Save";
  return <button onClick={save} disabled={status === "saving"}>{label}</button>;
}`,
  },

  // ───────────── Muhammad Daniyal Aslam · JavaScript ─────────────
  {
    id: "use-of-eval",
    name: "Use of eval()",
    owner: "daniyal",
    category: "JavaScript",
    severity: "high",
    summary: "Code runs a string as JavaScript with eval(), new Function() or a string timer.",
    why: "eval runs whatever text it gets, so any outside input in it is a code-injection hole. It's also slow, because the engine can't optimise code it hasn't seen.",
    detection:
      "Reports calls to the global eval (including window.eval), execScript, new Function() / Function(), and setTimeout / setInterval called with a string.",
    fix: "Use JSON.parse for data, normal functions for code, and pass functions (not strings) to timers.",
    autoFix: "Inlines eval of fixed code, swaps eval-based JSON parsing for JSON.parse, turns new Function(...) into a real function and string timers into arrow functions.",
    source: "ESLint no-eval, no-implied-eval, no-new-func; MDN “Never use eval()!”",
    bad: `const settingsText = '{"theme":"dark"}';
const settings = eval("(" + settingsText + ")");
setTimeout("console.log('saved')", 500);`,
    good: `const settingsText = '{"theme":"dark"}';
const settings = JSON.parse(settingsText);
setTimeout(() => console.log("saved"), 500);`,
  },
  {
    id: "loose-equality",
    name: "Loose Equality",
    owner: "daniyal",
    category: "JavaScript",
    severity: "medium",
    summary: "== or != is used, which converts types before comparing.",
    why: "Loose equality has surprising rules: 0 == \"\" and \"1\" == 1 are true, and null == undefined. Bugs from these conversions are hard to spot in review.",
    detection: "Reports every == and != comparison.",
    fix: "Use === and !==. To check for both null and undefined, say so explicitly.",
    autoFix: "Changes == to === and != to !==. For x == null it writes x === null || x === undefined so the meaning stays the same.",
    source: "ESLint eqeqeq",
    bad: `function isEmpty(value) {
  return value == "" || value == null;
}`,
    good: `function isEmpty(value) {
  return value === "" || value === null || value === undefined;
}`,
  },
  {
    id: "undeclared-variable",
    name: "Undeclared Variable",
    owner: "daniyal",
    category: "JavaScript",
    severity: "high",
    summary: "A variable is used or assigned without ever being declared.",
    why: "Assigning to an undeclared name silently creates a global variable (or throws in strict mode); reading one throws a ReferenceError. Both are often typos.",
    detection:
      "Uses Babel's scope analysis to find names with no declaration in any enclosing scope, ignoring standard browser, Node.js and test-runner globals and TypeScript types.",
    fix: "Declare the variable with const or let in the right scope, or fix the typo.",
    autoFix: "Adds let where the variable is first assigned (or at the top of the file when it's shared), or corrects a misspelled name to the closest declared one.",
    source: "ESLint no-undef",
    bad: `function countVisits() {
  visits = 0;
  visits++;
  return visits;
}`,
    good: `function countVisits() {
  let visits = 0;
  visits++;
  return visits;
}`,
  },
  {
    id: "use-before-define",
    name: "Use Before Define",
    owner: "daniyal",
    category: "JavaScript",
    severity: "medium",
    summary: "A variable or function is used above the line that declares it.",
    why: "With let and const this crashes (the temporal dead zone); with var it's silently undefined; with functions it works only because of hoisting. In every case the code reads out of order.",
    detection:
      "For every declaration, reports uses that come earlier in the same function. Uses inside nested functions are allowed, since they usually run later.",
    fix: "Move the declaration above its first use.",
    autoFix: "Moves the declaration above the statement that first uses it, when everything it depends on is already defined there.",
    source: "ESLint no-use-before-define",
    bad: `const total = price * quantity;
const price = 250;
const quantity = 3;`,
    good: `const price = 250;
const quantity = 3;
const total = price * quantity;`,
  },
  {
    id: "missing-curly-braces",
    name: "Missing Curly Braces",
    owner: "daniyal",
    category: "JavaScript",
    severity: "low",
    summary: "An if, else, for or while body has no curly braces.",
    why: "Without braces only the next statement is guarded. Adding a second line later looks guarded but isn't, which caused real bugs such as Apple's “goto fail”.",
    detection: "Reports if, else, for, for...in, for...of, while and do...while bodies that aren't blocks.",
    fix: "Always wrap the body in { }.",
    autoFix: "Wraps the body in curly braces, keeping it on the same line or putting it on its own lines to match the code.",
    source: "ESLint curly",
    bad: `function notify(user) {
  if (!user.email)
    return;
  for (const channel of user.channels) send(channel);
}`,
    good: `function notify(user) {
  if (!user.email) {
    return;
  }
  for (const channel of user.channels) {
    send(channel);
  }
}`,
  },
];

export const antiPatternById = Object.fromEntries(antiPatterns.map((pattern) => [pattern.id, pattern])) as Record<
  AntiPatternId,
  AntiPattern
>;

export const severityLabel: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };
