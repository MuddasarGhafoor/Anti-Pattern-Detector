/** Text and code for the home page. */

export const heroSnippet = {
  fileName: "profile.jsx",
  code: `import { useRef, useState } from "react";

function Profile({ user }) {
  const [name] = useState(user.name);
  const inputRef = useRef(null);

  function save() {
    if (inputRef.current.value == "") return;
    document.getElementById("greeting").textContent = name;
  }

  return <input ref={inputRef} defaultValue={name} onBlur={save} />;
}
`,
};

/** Shown before and after "Fix all" in the refactoring section. */
export const refactorSnippet = {
  fileName: "discount.js",
  code: `function applyDiscount(cart, code) {
  var self = this;
  code = code.trim().toUpperCase();
  if (code == "") return cart.total;
  cart.items.forEach(function (item) {
    self.markDiscounted(item, code);
  });
  return eval("cart.total * 0.9");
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
    text: "Each finding is underlined in the editor, grouped by anti-pattern and member, and linked to an explanation.",
  },
  {
    title: "Refactor and compare",
    text: "Fix one finding or all of them at once, follow a step-by-step guide for the rest, then compare the code and open the quality report.",
  },
];

export const internals = [
  {
    title: "A real parser, not search",
    text: "Babel turns the code into a syntax tree with scope information, so a == inside a string or comment never counts, and renamed variables are still followed.",
  },
  {
    title: "Limits from research",
    text: "Size limits come from ReactSniffer's study of React projects (128-line components, 13 props, 218-line files) and the Airbnb style guide. You can change them in Settings.",
  },
  {
    title: "Your code stays with you",
    text: "Everything runs in the browser. Nothing is uploaded, and the last code you checked is kept only in this browser.",
  },
  {
    title: "Fixes that keep the meaning",
    text: "A fix is offered only when the tool can prove it's safe, and every Fix all round is checked to still parse. Risky cases are left for you, with a note.",
  },
  {
    title: "One file per anti-pattern",
    text: "The 20 rules live in lib/rules, in one folder per member, each with its own detection and fix. Where a fix needs a person's judgement, the rule writes a step-by-step guide for your code instead.",
  },
  {
    title: "Tested",
    text: "Automated tests check every catalog example, the example files, common false positives and the output of each fix.",
  },
];
