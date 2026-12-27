"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Diagnostic } from "@codemirror/lint";
import { ClipboardCopy, Download, Eraser, FileCodeCorner, Settings2, Upload } from "lucide-react";
import { toast } from "sonner";
import { antiPatternById, type Severity } from "@/content/anti-patterns";
import { sampleById, samples, tourSample, type Sample } from "@/content/samples";
import { CodeEditor, type CodeEditorHandle } from "@/components/detector/code-editor";
import { ExamplesMenu } from "@/components/detector/examples-menu";
import { ResultsPanel, type MemberFilter } from "@/components/detector/results-panel";
import { SettingsDialog } from "@/components/detector/settings-dialog";
import { useActivityLog, type Arrival, type PendingChange } from "@/components/detector/use-activity-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { analyze } from "@/lib/detector/analyze";
import { buildReport, plainMessage } from "@/lib/detector/report";
import { normalizeSettings, type DetectorSettings } from "@/lib/detector/settings";
import type { AnalysisResult, Finding } from "@/lib/detector/types";
import { hashCode } from "@/lib/activity";
import { readJSON, storageKeys, writeJSON } from "@/lib/storage";

const CODE_KEY = storageKeys.code;
const SETTINGS_KEY = storageKeys.settings;
const MAX_FILE_BYTES = 512 * 1024;
const ACCEPTED = ".js,.jsx,.ts,.tsx,.mjs,.cjs,.mts,.cts";
const SCRIPT_FILE = /\.[cm]?[jt]sx?$/i;

const lintSeverity: Record<Severity, Diagnostic["severity"]> = { high: "error", medium: "warning", low: "info" };

/** The last analysis and the inputs it was made from (to tell when it's out of date). */
type Analysis = { code: string; fileName: string; settings: DetectorSettings; result: AnalysisResult | null };

function runAnalysis(code: string, fileName: string, settings: DetectorSettings): Analysis {
  return { code, fileName, settings, result: code.trim() ? analyze(code, { settings, fileName }) : null };
}

type Initial = {
  code: string;
  fileName: string;
  example: Sample | null;
  /** The user's own saved code that a `?example=` link replaced. */
  replaced: { code: string; fileName: string } | null;
  /** Where the code came from, for the activity history. */
  arrival: Arrival;
};

const exampleLabel = (sample: Sample) => `Loaded the “${sample.title}” example`;

function loadInitial(exampleId: string | null): Initial {
  const saved = readJSON(CODE_KEY) as { code?: unknown; fileName?: unknown } | null;
  const savedCode = typeof saved?.code === "string" ? saved.code : null;
  const savedName = typeof saved?.fileName === "string" && saved.fileName ? saved.fileName : "untitled.jsx";
  const example = exampleId ? (sampleById.get(exampleId) ?? null) : null;

  if (example) {
    const own = savedCode !== null && savedCode.trim() !== "" && !samples.some((sample) => sample.code === savedCode);
    return {
      code: example.code,
      fileName: example.fileName,
      example,
      replaced: own ? { code: savedCode, fileName: savedName } : null,
      arrival: { source: "example", label: exampleLabel(example), fresh: true },
    };
  }
  if (savedCode !== null) {
    return {
      code: savedCode,
      fileName: savedName,
      example: null,
      replaced: null,
      arrival: { source: "saved", label: "Code saved in this browser", fresh: false },
    };
  }
  return {
    code: tourSample.code,
    fileName: tourSample.fileName,
    example: null,
    replaced: null,
    arrival: { source: "example", label: exampleLabel(tourSample), fresh: false },
  };
}

/** Tooltip text for a diagnostic: the anti-pattern's name, then the message with `code` spans. */
function renderDiagnostic(title: string, message: string) {
  const root = document.createElement("div");
  const heading = document.createElement("strong");
  heading.className = "cm-diagnostic-title";
  heading.textContent = title;
  const body = document.createElement("div");
  message.split("`").forEach((part, index) => {
    if (index % 2 === 0) {
      body.append(part);
      return;
    }
    const code = document.createElement("code");
    code.textContent = part;
    body.append(code);
  });
  root.append(heading, body);
  return root;
}

function ToolbarButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon" aria-label={label} disabled={disabled} onClick={onClick} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** The detector: code editor on the left, findings on the right. */
export function DetectorWorkspace() {
  const searchParams = useSearchParams();
  const [initial] = useState(() => loadInitial(searchParams.get("example")));
  const [code, setCode] = useState(initial.code);
  const [fileName, setFileName] = useState(initial.fileName);
  const [settings, setSettings] = useState(() => normalizeSettings(readJSON(SETTINGS_KEY)));
  const [analysis, setAnalysis] = useState(() => runAnalysis(initial.code, initial.fileName, settings));
  const [filter, setFilter] = useState<MemberFilter>("all");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);

  const editor = useRef<CodeEditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Latest values for callbacks that run later (toasts, leaving the page).
  const codeRef = useRef(code);
  const fileNameRef = useRef(fileName);

  const stale = analysis.code !== code || analysis.fileName !== fileName || analysis.settings !== settings;
  const result = analysis.result;
  const typescript = result?.ok ? result.language === "typescript" : /\.[cm]?tsx?$/i.test(fileName);
  const activity = useActivityLog(analysis, initial.arrival);

  useEffect(() => {
    codeRef.current = code;
    fileNameRef.current = fileName;
  }, [code, fileName]);

  // Save right away when leaving the page (the report reads the saved code).
  useEffect(() => {
    const latest = { code: codeRef, fileName: fileNameRef };
    return () => writeJSON(CODE_KEY, { code: latest.code.current, fileName: latest.fileName.current });
  }, []);

  // Typing: check again once the user pauses.
  useEffect(() => {
    if (!stale) return;
    const timer = window.setTimeout(() => setAnalysis(runAnalysis(code, fileName, settings)), 250);
    return () => window.clearTimeout(timer);
  }, [stale, code, fileName, settings]);

  // Keep the code and settings between visits.
  useEffect(() => {
    const timer = window.setTimeout(() => writeJSON(CODE_KEY, { code, fileName }), 400);
    return () => window.clearTimeout(timer);
  }, [code, fileName]);

  useEffect(() => {
    writeJSON(SETTINGS_KEY, settings);
  }, [settings]);

  // Opened from a "Try it" link: tidy the URL, and offer the user's own code back.
  useEffect(() => {
    if (!initial.example) return;
    window.history.replaceState(null, "", window.location.pathname);
    const replaced = initial.replaced;
    if (replaced) {
      toast(`Loaded the “${initial.example.title}” example`, {
        id: "example-loaded",
        description: "It replaced the code you had here before.",
        action: {
          label: "Bring mine back",
          onClick: () => {
            const saved = activity.saved();
            activity.expect(
              saved && saved.codeHash === hashCode(replaced.code)
                ? { kind: "resume", session: saved, label: "Brought back your code" }
                : { kind: "shared", source: "restored", label: "Brought back your code" },
            );
            setCode(replaced.code);
            setFileName(replaced.fileName);
          },
        },
      });
    }
  }, [initial, activity]);

  /** Swaps in new code (example, upload) and checks it right away. */
  function replaceCode(next: string, nextFileName = fileName) {
    setCode(next);
    setFileName(nextFileName);
    setAnalysis(runAnalysis(next, nextFileName, settings));
  }

  function updateSettings(next: DetectorSettings) {
    setSettings(next);
    setAnalysis(runAnalysis(code, fileName, next));
  }

  /**
   * Starts over with new code and no filter. Offers Undo when it replaced the
   * user's own code. `change` tells the activity history what happened (a new start or a restore).
   */
  function startWith(next: string, nextFileName: string, message?: string, change?: PendingChange) {
    const previous = { code, fileName, session: activity.current() };
    if (change) activity.expect(change);
    replaceCode(next, nextFileName);
    setFilter("all");
    const own = previous.code.trim() !== "" && !samples.some((sample) => sample.code === previous.code);
    if (message || own) {
      toast(message ?? "Code replaced", {
        action: own
          ? {
              label: "Undo",
              onClick: () => {
                activity.expect(
                  previous.session
                    ? { kind: "resume", session: previous.session, label: "Undid the change" }
                    : { kind: "shared", source: "restored", label: "Brought back your code" },
                );
                setCode(previous.code);
                setFileName(previous.fileName);
              },
            }
          : undefined,
      });
    }
  }

  /** A paste replaced all the code: treat it like opening a new file. */
  function pastedNewCode() {
    activity.expect({ kind: "shared", source: "paste", label: "Pasted code" });
    setFilter("all");
  }

  async function openFile(file: File) {
    if (!SCRIPT_FILE.test(file.name)) {
      toast.error("Choose a JavaScript or TypeScript file (.js, .jsx, .ts or .tsx).");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      toast.error("That file is larger than 512 KB. Try a smaller file.");
      return;
    }
    startWith(await file.text(), file.name, `Opened ${file.name}`, { kind: "shared", source: "upload", label: `Uploaded ${file.name}` });
  }

  /** The same finding in an up-to-date analysis (the code may have changed since it was shown). */
  function currentFinding(finding: Finding): Finding | null {
    if (!stale) return finding;
    const fresh = runAnalysis(code, fileName, settings);
    setAnalysis(fresh);
    if (!fresh.result?.ok) return null;
    return (
      fresh.result.findings.find((item) => item.key === finding.key) ??
      fresh.result.findings.find(
        (item) => item.ruleId === finding.ruleId && item.line === finding.line && item.message === finding.message,
      ) ??
      null
    );
  }

  function reveal(finding: Finding) {
    const target = currentFinding(finding) ?? finding;
    editor.current?.reveal(target.from, target.to);
  }

  async function copy(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(message);
    } catch {
      toast.error("Couldn't copy. Your browser blocked clipboard access.");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName.trim() || "code.js";
    link.click();
    URL.revokeObjectURL(url);
  }

  const diagnostics = useMemo<Diagnostic[]>(() => {
    const current = analysis.result;
    if (!current) return [];
    if (!current.ok) {
      const at = Math.min(current.error.offset, analysis.code.length);
      return [
        { from: at, to: Math.min(at + 1, analysis.code.length), severity: "error", message: current.error.message, source: "Syntax" },
      ];
    }
    return current.findings.map((finding) => {
      const pattern = antiPatternById[finding.ruleId];
      return {
        from: finding.from,
        to: finding.to,
        severity: lintSeverity[pattern.severity],
        source: pattern.name,
        message: `${pattern.name}: ${plainMessage(finding.message)}`,
        renderMessage: () => renderDiagnostic(pattern.name, finding.message),
      };
    });
  }, [analysis]);

  const hasFiles = (event: React.DragEvent) => Array.from(event.dataTransfer.types).includes("Files");

  return (
    <div className="flex flex-1 flex-col lg:grid lg:h-[calc(100dvh-4rem-1px)] lg:flex-none lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)] lg:grid-rows-1">
      <div className="flex min-h-0 flex-col border-b lg:border-r lg:border-b-0">
        {/* Toolbar */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-3">
          <div className="relative">
            <FileCodeCorner className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="File name"
              value={fileName}
              onChange={(event) => setFileName(event.target.value)}
              spellCheck={false}
              // Grows with the name (monospace, so 1ch is one character).
              style={{ width: `calc(${Math.min(Math.max(fileName.length, 14), 36)}ch + 2.75rem)` }}
              className="pl-8 font-mono text-xs"
            />
          </div>
          <ExamplesMenu
            onSelect={(sample) => startWith(sample.code, sample.fileName, undefined, { kind: "shared", source: "example", label: exampleLabel(sample) })}
          />
          <Button variant="outline" onClick={() => fileInput.current?.click()}>
            <Upload />
            Upload
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED}
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void openFile(file);
            }}
          />
          <div className="ml-auto flex items-center gap-1">
            <div className="flex items-center">
              <ToolbarButton label="Copy code" onClick={() => void copy(code, "Code copied")} disabled={!code}>
                <ClipboardCopy />
              </ToolbarButton>
              <ToolbarButton label="Download" onClick={download} disabled={!code}>
                <Download />
              </ToolbarButton>
              <ToolbarButton label="Clear" onClick={() => startWith("", fileName, "Cleared the editor")} disabled={!code}>
                <Eraser />
              </ToolbarButton>
              <ToolbarButton label="Settings" onClick={() => setSettingsOpen(true)}>
                <Settings2 />
              </ToolbarButton>
            </div>
          </div>
        </div>

        {/* Editor */}
        <div
          className="relative h-[60dvh] min-h-0 bg-code lg:h-auto lg:flex-1"
          onDragOverCapture={(event) => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            event.stopPropagation();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
          }}
          onDropCapture={(event) => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            event.stopPropagation();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file) void openFile(file);
          }}
        >
          <div className="h-full">
            <CodeEditor
              ref={editor}
              value={code}
              onChange={setCode}
              onPasteAll={pastedNewCode}
              diagnostics={diagnostics}
              typescript={typescript}
            />
          </div>
          {dragging && (
            <div className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-background/85 text-sm font-medium">
              Drop the file to check it
            </div>
          )}
        </div>

        {/* Status bar */}
        <div className="flex h-9 shrink-0 items-center justify-between gap-4 border-t px-4 font-mono text-[11px] text-muted-foreground">
          <span className="truncate">
            {result?.ok
              ? [
                  result.language === "typescript" ? "TypeScript" : "JavaScript",
                  result.isReact ? "React" : null,
                  `${result.lineCount} ${result.lineCount === 1 ? "line" : "lines"}`,
                  result.isReact ? `${result.componentCount} ${result.componentCount === 1 ? "component" : "components"}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : result
                ? `Syntax error on line ${result.error.line}`
                : "Empty"}
          </span>
          <span className="shrink-0 max-sm:hidden">Saved in this browser</span>
        </div>
      </div>

      <ResultsPanel
        result={result}
        settings={settings}
        checking={stale}
        filter={filter}
        onFilterChange={setFilter}
        onReveal={reveal}
        onCopyReport={() => result && void copy(buildReport(fileName, result), "Report copied as Markdown")}
        onShowError={(error) => editor.current?.reveal(error.offset, error.offset)}
        onLoadExample={() =>
          startWith(tourSample.code, tourSample.fileName, undefined, { kind: "shared", source: "example", label: exampleLabel(tourSample) })
        }
      />

      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} onChange={updateSettings} />
    </div>
  );
}
