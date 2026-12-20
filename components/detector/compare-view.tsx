"use client";

import { useEffect, useRef } from "react";
import { javascript } from "@codemirror/lang-javascript";
import { syntaxHighlighting } from "@codemirror/language";
import { MergeView, unifiedMergeView } from "@codemirror/merge";
import { EditorState } from "@codemirror/state";
import { EditorView, lineNumbers } from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";

type CompareViewProps = {
  original: string;
  current: string;
  typescript: boolean;
  layout: "split" | "unified";
};

// The default limit (500 changed characters) gives up early on a refactored file and marks
// everything as changed; this finds the real changes, with a time cap for huge files.
const diffConfig = { scanLimit: 20000, timeout: 400 };

function readOnly(typescript: boolean) {
  return [
    lineNumbers(),
    syntaxHighlighting(classHighlighter),
    javascript({ jsx: true, typescript }),
    // Long lines wrap so both sides stay readable next to each other.
    EditorView.lineWrapping,
    EditorState.readOnly.of(true),
    EditorView.editable.of(false),
  ];
}

/** Original code next to the refactored code, with the changes highlighted. */
export function CompareView({ original, current, typescript, layout }: CompareViewProps) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = host.current!;
    if (layout === "split") {
      const view = new MergeView({
        parent,
        a: { doc: original, extensions: readOnly(typescript) },
        b: { doc: current, extensions: readOnly(typescript) },
        highlightChanges: true,
        gutter: true,
        collapseUnchanged: { margin: 3, minSize: 6 },
        diffConfig,
      });
      return () => view.destroy();
    }
    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: current,
        extensions: [
          ...readOnly(typescript),
          unifiedMergeView({
            original,
            mergeControls: false,
            highlightChanges: true,
            collapseUnchanged: { margin: 3, minSize: 6 },
            diffConfig,
          }),
        ],
      }),
    });
    return () => view.destroy();
  }, [original, current, typescript, layout]);

  return <div ref={host} className="h-full min-h-0 overflow-auto" />;
}
