
/** Text and code for the home page. */

export const heroSnippet = {
  fileName: "search.jsx",
  code: `import { useState } from "react";

const apiKey = "live_9f2c71b0aa34";

export function SearchBox({ onResults }) {
  const [query, setQuery] = useState("");

  async function search(event) {
    event.preventDefault();
    console.log("Searching with key", apiKey);
    onResults(await findProducts(query));
  }

  return (
    <form onSubmit={search}>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
    </form>
  );
}

async function findProducts(query) {
  const url = "/search?q=" + encodeURIComponent(query);
  const response = await fetch(url);
  return await response.json();
}
`,
};

/** Shown with its findings. */
export const exampleSnippet = {
  fileName: "orders.js",
  code: `import { createHash } from "node:crypto";

export async function loadOrders(ids) {
  const orders = [];
  for (const id of ids) {
    orders.push(await getOrder(id));
  }
  return orders;
}

function getOrder(id) {
  return new Promise((resolve, reject) => {
    api
      .get("/orders/" + id)
      .then((reply) => resolve(reply.data))
      .catch(reject);
  });
}

export function sign(order) {
  const text = '{"id": "' + order.id + '", "total": ' + order.total + "}";
  return createHash("md5").update(text).digest("hex");
}
`,
};

export const steps = [
  {
    title: "Paste or upload code",
    text: "JavaScript, JSX, TypeScript or TSX. Drop a file on the editor, or start from one of the examples.",
  },
  {
    title: "Read the findings",
    text: "Each finding is underlined in the editor, grouped by anti-pattern and member, and linked to a page that explains it.",
  },
  {
    title: "Open the report",
    text: "See a score, the findings by severity and member, and download everything as a report.",
  },
];

export const internals = [
  {
    title: "A real parser, not search",
    text: "Babel turns the code into a syntax tree with scope information, so a word inside a string or comment never counts, and the tool knows which variable is which.",
  },
  {
    title: "From research papers",
    text: "All 20 anti-patterns come from three papers. Every page names its paper and what the paper calls the anti-pattern.",
  },
  {
    title: "Your code stays with you",
    text: "Everything runs in the browser. Nothing is uploaded, and the last code you checked is kept only in this browser.",
  },
  {
    title: "Few false alarms",
    text: "Code that has a good reason to look that way isn't reported. A loop whose rounds depend on each other, for example, is left alone.",
  },
  {
    title: "One file per anti-pattern",
    text: "The 20 rules live in lib/rules, in one folder per member.",
  },
  {
    title: "Tested",
    text: "Automated tests check every example, about 150 small pieces of code and common false alarms.",
  },
];
