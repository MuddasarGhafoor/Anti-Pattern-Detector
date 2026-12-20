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

/** A short React form with a few anti-patterns from every member (the detector's first screen). */
export const tourSample: Sample = {
  id: "tour",
  title: "A bit of everything",
  description: "A signup form with anti-patterns from all four members.",
  fileName: "signup-form.jsx",
  code: `import React, { useRef, useState } from "react";

export default function SignupForm({ onSubmit }) {
  const emailRef = useRef(null);
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [isFailed, setIsFailed] = useState(false);

  function handleSubmit(event) {
    event.preventDefault();
    const email = emailRef.current.value;
    if (email == "") return;

    lastEmail = email;
    setIsSending(true);
    document.getElementById("status").textContent = "Sending...";
    onSubmit(email).then(() => setIsSent(true)).catch(() => setIsFailed(true)).finally(() => setIsSending(false));
  }

  const renderMessage = () => {
    if (isSent) return <p className="success">Thanks! Check your inbox.</p>;
    if (isFailed) return <p className="error">Something went wrong. Please try again.</p>;
    return null;
  };

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="email">Email</label>
      <input id="email" type="email" ref={emailRef} />
      <button type="submit" disabled={isSending}>
        Sign up
      </button>
      <p id="status" />
      {renderMessage()}
    </form>
  );
}
`,
};

/** One longer file per member that shows all five of their anti-patterns together. */
export const memberSamples: Sample[] = [
  {
    id: "muddasar",
    title: "Shopping cart class",
    description: "Variable Re-assign, Assignment in Conditional Statement, This-Assign, Extra Bind and Lengthy Lines.",
    fileName: "cart.js",
    owner: "muddasar",
    code: `// cart.js: a small shopping cart widget
class Cart {
  constructor(element) {
    this.element = element;
    this.items = [];
    this.formatPrice = this.formatPrice.bind(this);
  }

  formatPrice(amount) {
    return "Rs " + amount.toFixed(2);
  }

  add(item, quantity) {
    quantity = Number(quantity) || 1;
    let total = item.price * quantity;
    total = \`\${quantity} x \${item.name} = \${this.formatPrice(total)}\`;
    this.items.push({ id: item.id, name: item.name, price: item.price, quantity: quantity, label: total });
    return total;
  }

  remove(id) {
    let item;
    if (item = this.items.find((entry) => entry.id === id)) {
      this.items.splice(this.items.indexOf(item), 1);
    }
  }

  watch() {
    var self = this;
    this.element.addEventListener("click", function (event) {
      const id = event.target.dataset.remove;
      if (id) {
        self.remove(id);
      }
    });
  }
}

export default Cart;
`,
  },
  {
    id: "nafeesa",
    title: "Profile card classes",
    description:
      "Force Update, Props in Initial State, Uncontrolled Components, JSX Outside the Render Method and Inheritance Instead of Composition.",
    fileName: "profile-card.jsx",
    owner: "nafeesa",
    code: `import React from "react";

class Card extends React.Component {
  renderTitle() {
    return <h2 className="card-title">{this.props.title}</h2>;
  }

  render() {
    return (
      <section className="card">
        {this.renderTitle()}
        {this.props.children}
      </section>
    );
  }
}

class ProfileCard extends Card {
  constructor(props) {
    super(props);
    this.state = { name: props.name };
    this.nameInput = React.createRef();
  }

  save = () => {
    this.props.onSave(this.nameInput.current.value);
    this.forceUpdate();
  };

  render() {
    return (
      <section className="card">
        {this.renderTitle()}
        <p>Hello, {this.state.name}</p>
        <input ref={this.nameInput} defaultValue={this.state.name} />
        <button onClick={this.save}>Save</button>
      </section>
    );
  }
}

export default ProfileCard;
`,
  },
  {
    id: "abeera",
    title: "User card component",
    description: "Direct DOM Manipulation, Too Many Props, Large Component, Large File and Multiple Booleans for State.",
    fileName: "user-card.jsx",
    owner: "abeera",
    code: `import { useState } from "react";

function Avatar({ src, name }) {
  return <img className="avatar" src={src} alt={name} />;
}

function Stat({ label, value }) {
  return (
    <div className="stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

export default function UserCard({
  id,
  name,
  email,
  avatar,
  role,
  team,
  city,
  joinedAt,
  bio,
  website,
  followers,
  following,
  posts,
  onFollow,
  onMessage,
}) {
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [isFailed, setIsFailed] = useState(false);

  function sendMessage() {
    setIsSending(true);
    onMessage(id)
      .then(() => {
        setIsSending(false);
        setIsSent(true);
      })
      .catch(() => {
        setIsSending(false);
        setIsFailed(true);
      });
  }

  function highlight() {
    document.getElementById("user-" + id).classList.add("highlighted");
  }

  function copyEmail() {
    navigator.clipboard.writeText(email);
  }

  function joinedLabel() {
    return new Date(joinedAt).toLocaleDateString();
  }

  function websiteHost() {
    return new URL(website).hostname;
  }

  return (
    <article id={"user-" + id} className="user-card" onMouseEnter={highlight}>
      <Avatar src={avatar} name={name} />
      <h2>{name}</h2>
      <p>
        {role}, {team}, {city}
      </p>
      <p>{bio}</p>
      <a href={website}>{websiteHost()}</a>
      <p>Joined {joinedLabel()}</p>
      <div className="stats">
        <Stat label="Followers" value={followers} />
        <Stat label="Following" value={following} />
        <Stat label="Posts" value={posts} />
      </div>
      <button onClick={() => onFollow(id)}>Follow</button>
      <button onClick={sendMessage} disabled={isSending}>
        {isSending ? "Sending..." : isSent ? "Sent" : "Message"}
      </button>
      {isFailed && <p className="error">Could not send the message.</p>}
      <button onClick={copyEmail}>Copy email</button>
    </article>
  );
}
`,
  },
  {
    id: "daniyal",
    title: "Settings loader",
    description: "Use of eval(), Loose Equality, Undeclared Variable, Use Before Define and Missing Curly Braces.",
    fileName: "settings.js",
    owner: "daniyal",
    code: `// settings.js: loads the user's saved settings and applies them
const welcome = "Welcome back, " + userName;
const userName = localStorage.getItem("name") || "guest";

applySettings();

function applySettings() {
  const saved = localStorage.getItem("settings");
  if (saved == null) return;

  const settings = eval("(" + saved + ")");
  if (settings.theme != "dark") document.body.classList.remove("dark");
  if (settings.fontSize) {
    document.documentElement.style.fontSize = setings.fontSize + "px";
  }
  lastApplied = Date.now();
}

document.title = welcome;
`,
  },
];

/** Code with none of the 20 anti-patterns, to show what a clean result looks like. */
export const cleanSample: Sample = {
  id: "clean",
  title: "Clean code",
  description: "A note form written without any of the 20 anti-patterns.",
  fileName: "note-form.jsx",
  code: `import { useState } from "react";

const MAX_LENGTH = 280;

function CharacterCount({ count }) {
  const left = MAX_LENGTH - count;
  return <span className={left < 0 ? "count over" : "count"}>{left}</span>;
}

export default function NoteForm({ onSave }) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("idle");

  async function handleSubmit(event) {
    event.preventDefault();
    if (text.trim() === "") {
      return;
    }
    setStatus("saving");
    try {
      await onSave(text);
      setText("");
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <textarea value={text} onChange={(event) => setText(event.target.value)} />
      <CharacterCount count={text.length} />
      <button type="submit" disabled={status === "saving"}>
        {status === "saving" ? "Saving..." : "Save note"}
      </button>
      {status === "error" && <p role="alert">Could not save the note.</p>}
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
  code: pattern.bad,
  owner: pattern.owner,
}));

export const samples: Sample[] = [tourSample, ...memberSamples, cleanSample, ...patternSamples];

export const sampleById = new Map(samples.map((sample) => [sample.id, sample]));
