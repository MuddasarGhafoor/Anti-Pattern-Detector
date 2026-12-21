"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import { bracketMatching, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { lintGutter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import { Compartment, EditorSelection, EditorState, type Transaction } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";

export type CodeEditorHandle = {
  /** Selects a range and scrolls it into view. */
  reveal: (from: number, to: number) => void;
  focus: () => void;
};

type CodeEditorProps = {
  value: string;
  onChange: (value: string) => void;
  diagnostics: Diagnostic[];
  typescript: boolean;
  /** A paste replaced all the code (or went into an empty editor): new code was shared. */
  onPasteAll?: () => void;
  ref?: Ref<CodeEditorHandle>;
};

/** Whether a transaction is a paste that replaced the whole document. */
function pastesOverEverything(transaction: Transaction) {
  if (!transaction.isUserEvent("input.paste")) return false;
  const length = transaction.startState.doc.length;
  let everything = length === 0 || transaction.startState.doc.toString().trim() === "";
  transaction.changes.iterChangedRanges((fromA, toA) => {
    if (fromA === 0 && toA === length) everything = true;
  });
  return everything;
}

/** The smallest change that turns `before` into `after` (keeps the cursor and scroll steady). */
function minimalChange(before: string, after: string) {
  let start = 0;
  const max = Math.min(before.length, after.length);
  while (start < max && before.charCodeAt(start) === after.charCodeAt(start)) start++;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before.charCodeAt(endBefore - 1) === after.charCodeAt(endAfter - 1)) {
    endBefore--;
    endAfter--;
  }
  return { from: start, to: endBefore, insert: after.slice(start, endAfter) };
}

/** CodeMirror 6 editor with JavaScript/TypeScript + JSX highlighting and finding markers. */
export function CodeEditor({ value, onChange, diagnostics, typescript, onPasteAll, ref }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const language = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const onPasteRef = useRef(onPasteAll);

  useEffect(() => {
    onChangeRef.current = onChange;
    onPasteRef.current = onPasteAll;
  }, [onChange, onPasteAll]);

  // Create the editor once.
  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          highlightActiveLine(),
          syntaxHighlighting(classHighlighter),
          language.current.of(javascript({ jsx: true, typescript })),
          lintGutter(),
          placeholder("Paste JavaScript or React code here, or drop a file…"),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.contentAttributes.of({ "aria-label": "Code to analyze", spellcheck: "false" }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            if (update.transactions.some(pastesOverEverything)) onPasteRef.current?.();
            onChangeRef.current(update.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
    // The initial value only; later values are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Outside changes (fixes, examples, uploads) become one undoable edit.
  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const current = editor.state.doc.toString();
    if (current === value) return;
    editor.dispatch({ changes: minimalChange(current, value) });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: language.current.reconfigure(javascript({ jsx: true, typescript })) });
  }, [typescript]);

  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    const length = editor.state.doc.length;
    const safe = diagnostics.filter((item) => item.from <= length && item.to <= length);
    editor.dispatch(setDiagnostics(editor.state, safe));
  }, [diagnostics]);

  useImperativeHandle(ref, () => ({
    reveal(from, to) {
      const editor = view.current;
      if (!editor) return;
      const length = editor.state.doc.length;
      const range = EditorSelection.range(Math.min(from, length), Math.min(to, length));
      editor.dispatch({ selection: range, effects: EditorView.scrollIntoView(range, { y: "center" }) });
      editor.focus();
    },
    focus() {
      view.current?.focus();
    },
  }));

  return <div ref={host} className="h-full min-h-0 overflow-hidden" />;
}
