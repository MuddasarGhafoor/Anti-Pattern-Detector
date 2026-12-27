import { antiPatterns } from "@/content/anti-patterns";
import type { MemberId } from "@/content/team";

/** Code that can be loaded into the detector from the Examples menu or a `?example=` link. */
export type Sample = {
  id: string;
  title: string;
  description: string;
  fileName: string;
  code: string;
  /** The member whose anti-patterns this sample shows. */
  owner?: MemberId;
};

/** A short React form with anti-patterns from every member (the detector's first screen). */
export const tourSample: Sample = {
  id: "tour",
  title: "A bit of everything",
  description: "A signup form with anti-patterns from all four members.",
  fileName: "signup-form.jsx",
  code: `import { useState } from "react";

const MAIL_API_KEY = "key_5f3a90c17be24d";

function Terms() {
  return <p className="terms">You can unsubscribe at any time.</p>;
}

export default function SignupForm({ user, onDone }) {
  const [email, setEmail] = useState("");
  const [isSending, setIsSending] = useState(false);

  async function saveEmail(address) {
    const body = '{"user": "' + user.name + '", "email": "' + address + '"}';
    const response = await fetch("/api/signup", { method: "POST", body });
    return await response.json();
  }

  function handleSubmit(event) {
    event.preventDefault();
    setIsSending(true);
    console.log("Sending with", MAIL_API_KEY);
    document.getElementById("greeting").innerHTML = "Thanks, " + user.name;
    saveEmail(email)
      .then((result) => Promise.resolve(result.id))
      .then(onDone)
      .finally(() => setIsSending(false));
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2 id="greeting">Join the newsletter</h2>
      <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      <button type="submit" disabled={isSending}>
        Sign up
      </button>
      <Terms />
    </form>
  );
}
`,
};

/** One realistic file per member that contains all five of their anti-patterns. */
export const memberSamples: Sample[] = [
  {
    id: "muddasar",
    title: "Report loader",
    description: "The five async anti-patterns with await and Promise.resolve().",
    fileName: "reports.js",
    owner: "muddasar",
    code: `const BASE_URL = "/api/reports";

/** Loads one report from the server. */
export async function loadReport(id) {
  const response = await fetch(BASE_URL + "/" + id);
  if (!response.ok) {
    throw new Error("Could not load report " + id);
  }
  return await response.json();
}

/** Loads every report on the page. */
export async function loadReports(ids) {
  const reports = [];
  for (const id of ids) {
    const report = await loadReport(id);
    reports.push({ ...report, loadedAt: Date.now() });
  }
  return reports;
}

/** The title shown above a report. */
export async function getTitle(report) {
  const date = new Date(report.createdAt);
  return report.name + " (" + date.getFullYear() + ")";
}

/** The reports that match the filter the user saved. */
export function applySavedFilter(reports, filter) {
  return Promise.resolve(filter.text).then((text) => {
    const word = text.trim().toLowerCase();
    return reports.filter((report) => report.name.toLowerCase().includes(word));
  });
}

/** The page size the user chose, or 20. */
export function getPageSize(storage) {
  return new Promise((resolve) => {
    const saved = Number(storage.getItem("page-size"));
    if (saved > 0) {
      resolve(saved);
    } else {
      resolve(20);
    }
  });
}
`,
  },
  {
    id: "nafeesa",
    title: "Task board",
    description: "The five React anti-patterns that cause renders nobody needs.",
    fileName: "task-board.jsx",
    owner: "nafeesa",
    code: `import { useState } from "react";

function BoardHelp() {
  return <p className="help">Click a task to mark it as done.</p>;
}

function Task({ task }) {
  return <span className={task.done ? "task done" : "task"}>{task.title}</span>;
}

function ClearButton({ onClear }) {
  return (
    <button type="button" onClick={onClear}>
      Clear the list
    </button>
  );
}

export default function TaskBoard({ initialTasks, onLog }) {
  const [tasks, setTasks] = useState(initialTasks);
  const [title, setTitle] = useState("");
  const [addedCount, setAddedCount] = useState(0);

  function handleAdd(event) {
    event.preventDefault();
    setTasks([...tasks, { id: Date.now(), title: title.trim(), done: false }]);
    setTitle("");
    onLog("Tasks added before this one: " + addedCount);
    setAddedCount(addedCount + 1);
  }

  const handleClear = () => {
    setTasks([]);
    onLog("Cleared the list");
  };

  const toggle = (id) => {
    setTasks(tasks.map((task) => (task.id === id ? { ...task, done: !task.done } : task)));
  };

  return (
    <section>
      <BoardHelp />
      <form onSubmit={handleAdd}>
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="New task" />
        <button type="submit">Add</button>
      </form>
      <ul>
        {tasks.map((task) => (
          <li key={task.id} onClick={() => toggle(task.id)}>
            <Task task={task} />
          </li>
        ))}
      </ul>
      <ClearButton onClear={handleClear} />
    </section>
  );
}
`,
  },
  {
    id: "abeera",
    title: "Chat widget",
    description: "Five ways to leak data or let a script in.",
    fileName: "chat-widget.js",
    owner: "abeera",
    code: `const chatConfig = {
  server: "wss://chat.example.com",
  apiKey: "chat_7d1e90b2c4f85a",
};

const list = document.querySelector("#messages");
const status = document.querySelector("#status");

/** Signs the visitor in, and remembers their name for next time. */
export async function signIn(name, password) {
  console.log("Signing in", { name, password });
  const session = await openSession(chatConfig, name, password);
  document.cookie = "chat-name=" + encodeURIComponent(name) + "; path=/; max-age=2592000";
  status.innerHTML = "Signed in as " + name;
  return session;
}

/** Adds one message to the list. */
export function showMessage(message) {
  list.insertAdjacentHTML(
    "beforeend",
    \`<li><strong>\${message.author}</strong><p>\${message.text}</p></li>\`,
  );
}

/** Tells the page around the widget how many messages are new. */
export function reportUnread(count) {
  window.parent.postMessage({ type: "unread", count }, "*");
}

window.addEventListener("message", (event) => {
  if (event.data.type === "message") {
    showMessage(event.data.message);
  }
});
`,
  },
  {
    id: "daniyal",
    title: "Backup service",
    description: "Three promise anti-patterns, JSON by hand and weak cryptography.",
    fileName: "backup.js",
    owner: "daniyal",
    code: `import { createHash } from "node:crypto";
import fs from "node:fs";

/** Reads a file from the backup folder. */
export function readBackup(name) {
  return new Promise((resolve, reject) => {
    fs.readFile("backups/" + name, "utf8", (error, text) => {
      if (error) {
        reject(error);
      } else {
        resolve(text);
      }
    });
  });
}

/** Sends a backup to the storage service. */
export function upload(storage, name, text) {
  return new Promise((resolve, reject) => {
    storage
      .save(name, text)
      .then((result) => resolve(result.url))
      .catch((error) => reject(error));
  });
}

/** Lists the backups that are finished. */
export function listFinished(storage) {
  return storage.list().then((files) => {
    if (files.length === 0) {
      return Promise.reject(new Error("There are no backups yet"));
    }
    return Promise.resolve(files.filter((file) => file.finished));
  });
}

/** The line that describes a backup in the log file. */
export function describe(file) {
  const checksum = createHash("sha1").update(file.text).digest("hex");
  return \`{"name": "\${file.name}", "size": \${file.size}, "checksum": "\${checksum}"}\`;
}
`,
  },
];

/** Code with none of the 20 anti-patterns, to show what a clean result looks like. */
export const cleanSample: Sample = {
  id: "clean",
  title: "Clean code",
  description: "A product search written without any of the 20 anti-patterns.",
  fileName: "product-search.jsx",
  code: `import { memo, useCallback, useRef, useState } from "react";

async function findProducts(text) {
  const response = await fetch("/api/products?q=" + encodeURIComponent(text));
  if (!response.ok) {
    throw new Error("The search didn't work. Please try again.");
  }
  return response.json();
}

const Product = memo(function Product({ product, onChoose }) {
  return (
    <li>
      <button type="button" onClick={() => onChoose(product.id)}>
        {product.name}
      </button>
    </li>
  );
});

export default function ProductSearch({ onChoose }) {
  const searchRef = useRef(null);
  const [products, setProducts] = useState([]);
  const [error, setError] = useState("");

  const handleChoose = useCallback((id) => onChoose(id), [onChoose]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    try {
      setProducts(await findProducts(searchRef.current.value));
    } catch (problem) {
      setError(problem.message);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <input ref={searchRef} type="search" />
      <button type="submit">Search</button>
      {error && <p role="alert">{error}</p>}
      <ul>
        {products.map((product) => (
          <Product key={product.id} product={product} onChoose={handleChoose} />
        ))}
      </ul>
    </form>
  );
}
`,
};

/** The "bad" example of every anti-pattern in the catalog. */
export const patternSamples: Sample[] = antiPatterns.map((pattern) => ({
  id: pattern.id,
  title: pattern.name,
  description: pattern.summary,
  fileName: `${pattern.id}.${pattern.category === "React" ? "jsx" : "js"}`,
  code: pattern.example,
  owner: pattern.owner,
}));

export const samples: Sample[] = [tourSample, ...memberSamples, cleanSample, ...patternSamples];

export const sampleById = new Map(samples.map((sample) => [sample.id, sample]));
