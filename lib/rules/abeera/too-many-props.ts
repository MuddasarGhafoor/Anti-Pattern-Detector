import traverse from "@babel/traverse";
import * as t from "@babel/types";
import { memberChain } from "@/lib/detector/ast";
import { at, codeList, linesOf, pascalName, plural } from "@/lib/detector/guide";
import type { ComponentInfo } from "@/lib/detector/react";
import { propNames } from "@/lib/rules/abeera/size";
import type { Guide, Rule, RuleContext, RuleHit } from "@/lib/detector/types";

/**
 * Too Many Props: a component that takes (or is passed) more props than the limit usually
 * does too much and is hard to reuse (ReactSniffer threshold: 13).
 */
export const tooManyProps: Rule = {
  id: "too-many-props",
  reactOnly: true,
  detect(context) {
    const { ast, components, settings } = context;
    const hits: RuleHit[] = [];
    const limit = settings.maxProps;

    for (const component of components) {
      const names = propNames(component);
      if (names.length <= limit) continue;
      hits.push({
        message: `\`${component.name}\` takes ${names.length} props (limit ${limit}). Group related props into objects or split the component.`,
        from: component.nameNode.start!,
        to: component.nameNode.end!,
        line: component.startLine,
        endLine: component.endLine,
        guide: definitionGuide(context, component, names),
      });
    }

    const seen = new Map<string, number>();
    traverse(ast, {
      JSXOpeningElement(path) {
        const name = path.node.name;
        const label = t.isJSXIdentifier(name) ? name.name : t.isJSXMemberExpression(name) ? "component" : null;
        if (!label || (t.isJSXIdentifier(name) && !/^[A-Z]/.test(label))) return;
        const attributes = path.node.attributes.filter(
          (attribute): attribute is t.JSXAttribute => t.isJSXAttribute(attribute) && !t.isJSXIdentifier(attribute.name, { name: "key" }),
        );
        if (attributes.length <= limit) return;
        const occurrence = (seen.get(label) ?? 0) + 1;
        seen.set(label, occurrence);
        hits.push({
          message: `\`<${label}>\` is passed ${attributes.length} props (limit ${limit}).`,
          from: name.start!,
          to: name.end!,
          line: path.node.loc!.start.line,
          endLine: path.node.loc!.end.line,
          guide: usageGuide(context, path.node, label, attributes, occurrence),
        });
      },
    });
    return hits;
  },
};

// ───────────── Step-by-step guides ─────────────

/** Words that usually belong to the same object, by group name. */
const groupWords: Record<string, string[]> = {
  person: [
    "firstname", "lastname", "middlename", "fullname", "displayname", "nickname", "name", "username", "email",
    "phone", "mobile", "avatar", "avatarurl", "photo", "photourl", "picture", "bio", "age", "birthday",
    "birthdate", "gender", "initials", "handle",
  ],
  address: [
    "street", "street1", "street2", "address", "address1", "address2", "addressline1", "addressline2", "city",
    "state", "province", "region", "zip", "zipcode", "postcode", "postalcode", "country", "countrycode",
    "latitude", "longitude", "lat", "lng",
  ],
  job: [
    "company", "companyname", "role", "jobtitle", "team", "department", "dept", "manager", "position", "employer",
    "salary", "joinedat", "joindate", "startdate", "hiredat", "hiredate", "level", "seniority", "office",
  ],
  product: ["price", "currency", "discount", "sku", "stock", "quantity", "qty", "rating", "reviews", "category", "brand"],
  appearance: ["color", "size", "variant", "theme", "width", "height", "tone", "shape", "elevation", "align"],
};

/** First words that don't name a thing (`onClick`, `isOpen`, `maxItems`). */
const notAPrefix = new Set([
  "on", "is", "has", "show", "hide", "can", "should", "set", "get", "handle", "default", "initial", "max", "min",
  "allow", "enable", "disable", "use", "render", "with", "no",
]);
const reserved = new Set(["new", "class", "for", "do", "if", "in", "default", "function", "delete", "switch", "case", "this", "var", "let", "const"]);

type Member = { prop: string; key: string };
type Group = { name: string; members: Member[] };

/** Splits props into objects that belong together: shared prefixes (`userName`, `userEmail`) first, then common words. */
function groupProps(names: string[]) {
  const groups: Group[] = [];
  const left = new Set(names);

  const byPrefix = new Map<string, Member[]>();
  for (const name of names) {
    const match = /^([a-z]+)([A-Z0-9].*)$/.exec(name);
    if (!match || notAPrefix.has(match[1])) continue;
    const members = byPrefix.get(match[1]) ?? [];
    members.push({ prop: name, key: match[2][0].toLowerCase() + match[2].slice(1) });
    byPrefix.set(match[1], members);
  }
  for (const [prefix, members] of byPrefix) {
    if (members.length < 2) continue;
    groups.push({ name: prefix, members });
    for (const member of members) left.delete(member.prop);
  }

  const handlers = [...left].filter((name) => /^on[A-Z]/.test(name));
  if (handlers.length >= 2) {
    groups.push({ name: "actions", members: handlers.map((prop) => ({ prop, key: prop })) });
    for (const name of handlers) left.delete(name);
  }
  const flags = [...left].filter((name) => /^(is|has|show|hide|can|should|allow|enable|disable)[A-Z]/.test(name));
  if (flags.length >= 2) {
    groups.push({ name: "options", members: flags.map((prop) => ({ prop, key: prop })) });
    for (const name of flags) left.delete(name);
  }
  for (const [group, words] of Object.entries(groupWords)) {
    const members = [...left].filter((name) => words.includes(name.toLowerCase()));
    if (members.length < 2) continue;
    groups.push({ name: group, members: members.map((prop) => ({ prop, key: prop })) });
    for (const name of members) left.delete(name);
  }

  // Keep the order props were written in, and avoid names that clash with a prop or a keyword.
  const rest = names.filter((name) => left.has(name));
  for (const group of groups) {
    if (rest.includes(group.name) || reserved.has(group.name)) group.name = `${group.name}Info`;
  }
  groups.sort((a, b) => names.indexOf(a.members[0].prop) - names.indexOf(b.members[0].prop));
  return { groups, rest };
}

function describeGroups(groups: Group[]) {
  return groups.map((group) => `\`${group.name}\` for ${codeList(group.members.map((member) => member.prop), 5)}`).join("; ");
}

/** `{ firstName, lastName, email, … }`, kept to one readable line. */
function objectOf(entries: string[], max = 5) {
  const shown = entries.slice(0, max);
  return `{ ${shown.join(", ")}${entries.length > max ? ", …" : ""} }`;
}

function definitionGuide({ ast, lines, settings }: RuleContext, component: ComponentInfo, names: string[]): Guide {
  const name = component.name;
  const limit = settings.maxProps;
  const { groups, rest } = groupProps(names);
  const newProps = [...groups.map((group) => group.name), ...rest];
  const params = component.kind === "function" ? (component.path.node as t.Function).params[0] : undefined;

  // Where the component is rendered in this file.
  let usage: t.JSXOpeningElement | null = null;
  traverse(ast, {
    JSXOpeningElement(path) {
      if (t.isJSXIdentifier(path.node.name, { name })) {
        usage = path.node;
        path.stop();
      }
    },
  });
  const firstUsage = usage as t.JSXOpeningElement | null;

  const signature =
    component.kind === "class"
      ? `const ${objectOf(newProps, 6)} = this.props;`
      : `function ${name}(${objectOf(newProps, 6)}) {`;
  const unpack = groups
    .slice(0, 4)
    .map((group) => `  const ${objectOf(group.members.map((member) => (member.key === member.prop ? member.prop : `${member.key}: ${member.prop}`)))} = ${group.name};`);
  const callers = [
    `<${name}`,
    ...groups.slice(0, 4).map((group) => `  ${group.name}={${objectOf(group.members.map((member) => (member.key === member.prop ? member.prop : `${member.key}: ${member.prop}`)), 4)}}`),
    ...rest.slice(0, 3).map((prop) => `  ${prop}={${prop}}`),
    "/>",
  ];

  return {
    id: `too-many-props:def:${name}`,
    steps: [
      {
        title: `Count what ${name} takes`,
        text: `\`${name}\` reads ${names.length} props (limit ${limit}): ${codeList(names, 6)}.`,
        at: at(params ?? component.nameNode),
      },
      groups.length
        ? {
            title: "Group props that belong together",
            text: `These props describe the same things, so pass them as ${groups.length === 1 ? "one object" : `${groups.length} objects`}: ${describeGroups(groups)}. Inside, read \`${groups[0].name}.${groups[0].members[0].key}\`, or unpack the groups at the top so the rest of the code stays the same.`,
            code: [component.kind === "class" ? `render() {\n  ${signature}` : signature, ...unpack, "  // …"].join("\n"),
            at: at(params ?? component.nameNode),
          }
        : {
            title: "Look for props that belong together",
            text: `None of the names share a prefix or a topic. Look for props that describe one thing (a user, an address, a set of handlers) and pass each set as one object. If nothing belongs together, \`${name}\` is doing several jobs: see the next step.`,
            at: at(params ?? component.nameNode),
          },
      {
        title: "Update the places that render it",
        text: firstUsage
          ? `\`<${name}>\` is rendered on ${linesOf(lines, firstUsage)}. Pass the new objects there instead of the single values.`
          : `Every \`<${name}>\` in your app then passes the new objects instead of the single values.`,
        code: groups.length ? callers.join("\n") : undefined,
        at: at(firstUsage ?? component.nameNode),
      },
      {
        title: "Or split it into smaller components",
        text: groups.length
          ? `If each group is shown in its own part of the JSX, give that part a small component of its own. \`${name}\` then only passes each one the object it needs.`
          : `Split \`${name}\` by job (for example, a header, a form and a list) so each part only takes the props it uses.`,
        code: groups.length
          ? groups
              .slice(0, 4)
              .map((group) => `<${pascalName(group.name)}Details ${group.name}={${group.name}} />`)
              .join("\n")
          : undefined,
        at: at(component.nameNode),
      },
      {
        title: "Check the result",
        text: `The finding goes away once \`${name}\` reads ${limit} props or fewer.${groups.length ? ` With these groups it takes ${newProps.length}.` : ""}`,
        at: at(component.nameNode),
      },
    ],
  };
}

/** Source of a JSX attribute's value, as an object entry (`city`, `city: form.city`, `disabled: true`). */
function entryOf(code: string, attribute: t.JSXAttribute, key: string) {
  const value = attribute.value;
  if (!value) return `${key}: true`;
  const expression = t.isJSXExpressionContainer(value) ? value.expression : value;
  if (t.isJSXEmptyExpression(expression)) return `${key}: undefined`;
  if (t.isIdentifier(expression, { name: key })) return key;
  const text = code.slice(expression.start!, expression.end!).replace(/\s+/g, " ");
  return `${key}: ${text.length > 28 ? `${text.slice(0, 27)}…` : text}`;
}

function usageGuide(
  { code, lines, components, settings }: RuleContext,
  element: t.JSXOpeningElement,
  label: string,
  attributes: t.JSXAttribute[],
  occurrence: number,
): Guide {
  const limit = settings.maxProps;
  const named = attributes.filter((attribute) => t.isJSXIdentifier(attribute.name));
  const names = named.map((attribute) => (attribute.name as t.JSXIdentifier).name);
  const byName = new Map(named.map((attribute) => [(attribute.name as t.JSXIdentifier).name, attribute]));

  // Values read from the same object: name={user.name} email={user.email} → user={user}.
  const sources = new Map<string, string[]>();
  for (const [prop, attribute] of byName) {
    const value = t.isJSXExpressionContainer(attribute.value) ? attribute.value.expression : null;
    const chain = value && t.isMemberExpression(value) ? memberChain(value) : null;
    if (!chain || chain.length !== 2) continue;
    sources.set(chain[0], [...(sources.get(chain[0]) ?? []), prop]);
  }
  const whole = [...sources].filter(([, props]) => props.length >= 2).sort((a, b) => b[1].length - a[1].length)[0];
  const remaining = whole ? names.filter((prop) => !whole[1].includes(prop)) : names;
  const { groups, rest } = groupProps(remaining);

  const lineFor = (group: Group) =>
    `  ${group.name}={${objectOf(group.members.map((member) => entryOf(code, byName.get(member.prop)!, member.key)), 4)}}`;
  const suggestion = [
    `<${label}`,
    ...(whole ? [`  ${whole[0]}={${whole[0]}}`] : []),
    ...groups.slice(0, 4).map(lineFor),
    ...rest.slice(0, 3).map((prop) => `  ${attributeText(code, byName.get(prop)!)}`),
    ...(rest.length > 3 ? ["  {/* … */}"] : []),
    "/>",
  ];
  const newCount = (whole ? 1 : 0) + groups.length + rest.length;
  const definition = components.find((component) => component.name === label);

  const reasons: string[] = [];
  if (whole) reasons.push(`${codeList(whole[1], 4)} all come from \`${whole[0]}\`, so pass \`${whole[0]}\` itself.`);
  if (groups.length) reasons.push(`${whole ? "Group the rest" : "Pass them as objects"}: ${describeGroups(groups)}.`);

  return {
    id: `too-many-props:use:${label}:${occurrence}`,
    steps: [
      {
        title: `See what <${label}> is passed`,
        text: `\`<${label}>\` gets ${attributes.length} props on ${linesOf(lines, element)} (limit ${limit}): ${codeList(names, 6)}.`,
        at: at(element),
      },
      {
        title: "Pass related values together",
        text: reasons.length
          ? reasons.join(" ")
          : "None of these values share an object or a topic. Look for values that describe one thing and pass them as one object, or split the component so each part needs fewer props.",
        code: reasons.length ? suggestion.join("\n") : undefined,
        at: at(element),
      },
      {
        title: `Change ${label} to match`,
        text: definition
          ? `\`${label}\` (${linesOf(lines, definition.path.node)}) then takes ${plural(newCount, "prop")} instead of ${attributes.length}. Read the values from the new objects inside it.`
          : `Open \`${label}\` and change its props the same way, so it reads the values from the new objects.`,
        at: at(definition?.nameNode ?? element.name),
      },
      {
        title: "Check the result",
        text: `The finding goes away once this \`<${label}>\` gets ${limit} props or fewer.`,
        at: at(element.name),
      },
    ],
  };
}

/** An attribute as written (`color="red"`, `onSave={save}`), on one line and kept short. */
function attributeText(code: string, attribute: t.JSXAttribute) {
  const text = code.slice(attribute.start!, attribute.end!).replace(/\s+/g, " ");
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}
