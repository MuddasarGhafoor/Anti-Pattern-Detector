import * as t from "@babel/types";
import { memberChain, uniqueName } from "@/lib/detector/ast";
import { indentAt, removalRange, sliceWithEdits, source } from "@/lib/detector/edits";
import { arrowBody } from "@/lib/detector/promises";
import type { Fixer, TextEdit } from "@/lib/detector/types";
import type { AwaitingLoop } from "@/lib/rules/muddasar/loop-over-array-with-await";

/** "files" → "file", "entries" → "entry", otherwise "item". */
function singular(name: string) {
  if (/ies$/.test(name)) return name.replace(/ies$/, "y");
  if (/(ss|us|is)$/.test(name) || !/[a-z]s$/.test(name)) return "item";
  return name.replace(/s$/, "");
}

function countAwaits(node: t.Node): number {
  if (t.isFunction(node)) return 0;
  let count = t.isAwaitExpression(node) ? 1 : 0;
  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const child = (node as unknown as Record<string, unknown>)[key];
    for (const item of Array.isArray(child) ? child : [child]) {
      if (item && typeof item === "object" && "type" in item) count += countAwaits(item as t.Node);
    }
  }
  return count;
}

/** `const results = [];` right before the loop, with nothing in between. */
function emptyArrayBefore({ path, collect }: AwaitingLoop) {
  const declarator = collect?.array.path;
  const declaration = declarator?.parentPath;
  if (!declarator?.isVariableDeclarator() || !declaration?.isVariableDeclaration() || declaration.node.declarations.length !== 1) return null;
  if (!t.isArrayExpression(declarator.node.init) || declarator.node.init.elements.length > 0) return null;
  if (declaration.container !== path.container || path.getPrevSibling().node !== declaration.node) return null;
  return { declaration: declaration.node, id: declarator.node.id, kind: collect!.array.constant ? "const" : declaration.node.kind };
}

/** Rewrites the loop as `await Promise.all(items.map(async (item) => { … }))`. */
export const fixLoopOverArrayWithAwait: Fixer<AwaitingLoop> = (target, { code }) => {
  const { path, list, counter, collect, continues } = target;
  const loop = path.node;
  const body = loop.body;
  let statements = t.isBlockStatement(body) ? body.body : [body];
  const edits: TextEdit[] = continues.map((node) => ({ from: node.start!, to: node.end!, insert: "return;" }));

  // The callback's parameters.
  let params: string;
  if (counter) {
    const [first] = statements;
    const alias = t.isVariableDeclaration(first) && first.declarations.length === 1 ? first.declarations[0] : null;
    const isAlias = alias !== null && counter.reads.some((read) => read === alias.init);
    let name: string;
    if (isAlias) {
      // `const file = files[i];` becomes the parameter.
      name = source(code, alias.id);
      edits.push({ ...removalRange(code, first.start!, first.end!), insert: "" });
      statements = statements.slice(1);
    } else name = uniqueName(singular(memberChain(list.node)?.at(-1) ?? ""), code);
    const readable = !isAlias || t.isIdentifier(alias.id);
    let others = counter.others;
    for (const read of counter.reads) {
      if (isAlias && read === alias.init) continue;
      const parent = counter.binding.referencePaths.find((reference) => reference.parent === read)?.parentPath?.parentPath;
      const isWritten = parent?.isAssignmentExpression() && parent.node.left === read;
      if (readable && !isWritten) edits.push({ from: read.start!, to: read.end!, insert: t.isIdentifier(alias?.id) && isAlias ? alias.id.name : name });
      else others++;
    }
    params = others > 0 ? `(${name}, ${counter.binding.identifier.name})` : `(${name})`;
  } else {
    const left = (loop as t.ForOfStatement | t.ForInStatement).left as t.VariableDeclaration;
    params = `(${source(code, left.declarations[0].id)})`;
  }

  const listText = source(code, list.node);
  const needsParens = !memberChain(list.node) && !t.isCallExpression(list.node) && !t.isArrayExpression(list.node);
  const items = list.kind === "keys" ? `Object.keys(${listText})` : list.kind === "iterable" ? `[...${listText}]` : needsParens ? `(${listText})` : listText;

  // The value each round gives: `results.push(value)` or the only thing it awaits.
  const last = statements.at(-1);
  const awaited = !collect && statements.length === 1 && t.isExpressionStatement(last) && t.isAwaitExpression(last.expression) ? last.expression : null;
  const value = collect ? (t.isAwaitExpression(collect.value) ? collect.value.argument : collect.value) : (awaited?.argument ?? null);
  const awaitsLeft = (collect || awaited ? statements.slice(0, -1) : statements).reduce((sum, item) => sum + countAwaits(item), 0) + (value ? countAwaits(value) : 0);
  const prefix = awaitsLeft > 0 ? "async " : "";
  const inside = (node: t.Node) => sliceWithEdits(code, node.start!, node.end!, edits.filter((edit) => edit.from >= node.start! && edit.to <= node.end!));

  let callback: string;
  if (value && statements.length === 1) {
    callback = `${prefix}${params} => ${arrowBody(inside(value))}`;
  } else {
    if (collect && value) {
      const text = inside(value);
      for (let index = edits.length - 1; index >= 0; index--) {
        if (edits[index].from >= collect.statement.start! && edits[index].to <= collect.statement.end!) edits.splice(index, 1);
      }
      edits.push({ from: collect.statement.start!, to: collect.statement.end!, insert: `return ${text};` });
    }
    const block = inside(body);
    callback = `${prefix}${params} => ${t.isBlockStatement(body) ? block : `{\n${indentAt(code, body.start!)}${block}\n${indentAt(code, loop.start!)}}`}`;
  }
  const all = `await Promise.all(${items}.map(${callback}))`;
  const fix = {
    label: "Run the rounds together with Promise.all",
    caution: "All items now start at the same time. Check that the service behind them accepts that many requests at once.",
  };

  const declared = emptyArrayBefore(target);
  if (collect && declared) {
    return {
      ...fix,
      edits: [{ from: declared.declaration.start!, to: loop.end!, insert: `${declared.kind} ${source(code, declared.id)} = ${all};` }],
    };
  }
  const statement = collect ? `${collect.array.identifier.name}.push(...(${all}));` : `${all};`;
  return { ...fix, edits: [{ from: loop.start!, to: loop.end!, insert: statement }] };
};
