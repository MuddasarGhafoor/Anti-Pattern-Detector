"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Diagnostic } from "@codemirror/lint";
import { ClipboardCopy, Columns2, Download, Eraser, FileCodeCorner, RotateCcw, Rows2, Settings2, Upload } from "lucide-react";
import { toast } from "sonner";
import { antiPatternById, type Severity } from "@/content/anti-patterns";
import { sampleById, samples, tourSample, type Sample } from "@/content/samples";
import { CodeEditor, type CodeEditorHandle } from "@/components/detector/code-editor";
import { CompareView } from "@/components/detector/compare-view";
import { ExamplesMenu } from "@/components/detector/examples-menu";
import { GuidePanel, type GuideStatus, type OpenGuide } from "@/components/detector/guide-panel";
import { ResultsPanel, type MemberFilter } from "@/components/detector/results-panel";
import { SettingsDialog } from "@/components/detector/settings-dialog";
import { useActivityLog, type Arrival, type PendingChange } from "@/components/detector/use-activity-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { analyze, applyFix, fixAll } from "@/lib/detector/analyze";
import { buildReport, plainMessage } from "@/lib/detector/report";
import { normalizeSettings, type DetectorSettings } from "@/lib/detector/settings";
import type { AnalysisResult, Finding } from "@/lib/detector/types";
import { hashCode, type NewEvent } from "@/lib/activity";
import { readProgress, writeProgress } from "@/lib/guide-progress";
import { readJSON, storageKeys, writeJSON } from "@/lib/storage";
import { cn } from "@/lib/utils";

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

/** Lets the browser paint (a spinner) before a long synchronous job starts. */
function nextPaint() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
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

/** The detector: code editor on the left, findings and fixes on the right. */
export function DetectorWorkspace() {
  const searchParams = useSearchParams();
  const [initial] = useState(() => loadInitial(searchParams.get("example")));
  const [code, setCode] = useState(initial.code);
  const [fileName, setFileName] = useState(initial.fileName);
  const [settings, setSettings] = useState(() => normalizeSettings(readJSON(SETTINGS_KEY)));
  const [analysis, setAnalysis] = useState(() => runAnalysis(initial.code, initial.fileName, settings));
  /** The code before the first fix, for the before/after view. */
  const [baseline, setBaseline] = useState<string | null>(null);
  const [view, setView] = useState<"code" | "compare">("code");
  const [layout, setLayout] = useState<"split" | "unified">(() =>
    window.matchMedia("(min-width: 1024px)").matches ? "split" : "unified",
  );
  const [filter, setFilter] = useState<MemberFilter>("all");
  const [pending, setPending] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** The step-by-step guide shown in place of the findings, and the steps ticked off in it. */
  const [guide, setGuide] = useState<OpenGuide | null>(null);
  const [guideDone, setGuideDone] = useState<string[]>([]);

  const editor = useRef<CodeEditorHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Latest values for callbacks that run later (async fixes, toasts, editor actions).
  const codeRef = useRef(code);
  const fileNameRef = useRef(fileName);
  const fixRef = useRef<(finding: Finding) => void>(() => {});

  const stale = analysis.code !== code || analysis.fileName !== fileName || analysis.settings !== settings;
  const result = analysis.result;
  const typescript = result?.ok ? result.language === "typescript" : /\.[cm]?tsx?$/i.test(fileName);
  const activity = useActivityLog(analysis, initial.arrival);

  const liveGuide = guide && result?.ok ? (result.findings.find((finding) => finding.guide?.id === guide.id) ?? null) : null;
  const guideStatus: GuideStatus = stale ? "checking" : !result ? "empty" : !result.ok ? "error" : liveGuide ? "open" : "fixed";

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

  /** Swaps in new code (example, upload, fix) and checks it right away. */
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
   * Starts over with new code: no before/after, no filter, no guide. Offers Undo when it replaced the
   * user's own code. `change` tells the activity history what happened (a new start or a restore).
   */
  function startWith(next: string, nextFileName: string, message?: string, change?: PendingChange) {
    const previous = { code, fileName, session: activity.current() };
    if (change) activity.expect(change);
    replaceCode(next, nextFileName);
    setBaseline(null);
    setView("code");
    setFilter("all");
    setGuide(null);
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
    setBaseline(null);
    setFilter("all");
    setGuide(null);
  }

  function openGuide(finding: Finding) {
    if (!finding.guide) return;
    setGuide({ id: finding.guide.id, ruleId: finding.ruleId, message: finding.message, steps: finding.guide.steps });
    setGuideDone(readProgress(finding.guide.id));
  }

  function closeGuide() {
    setGuide(null);
    requestAnimationFrame(() => document.getElementById("results-title")?.focus());
  }

  function toggleGuideStep(title: string) {
    if (!guide) return;
    const next = guideDone.includes(title) ? guideDone.filter((item) => item !== title) : [...guideDone, title];
    setGuideDone(next);
    writeProgress(guide.id, next);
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

  function undoFix(before: string, after: string) {
    if (codeRef.current !== after) {
      toast("The code has changed since then. Use Ctrl+Z in the editor to step back.");
      return;
    }
    activity.expect({ kind: "undo", label: "Undid a fix" });
    replaceCode(before);
    setBaseline((current) => (current === before ? null : current));
  }

  function commitFix(before: string, after: string, change: NewEvent, message: string, offerCompare: boolean, description?: string) {
    setBaseline((current) => current ?? before);
    activity.expect(change);
    replaceCode(after);
    toast.success(message, {
      description,
      action: { label: "Undo", onClick: () => undoFix(before, after) },
      cancel: offerCompare ? { label: "Compare", onClick: () => setView("compare") } : undefined,
    });
  }

  async function fixOne(finding: Finding) {
    if (pending) return;
    const target = currentFinding(finding);
    if (!target?.fix) {
      toast("The code changed, so this finding moved. Try the fix again.");
      return;
    }
    const before = code;
    setPending(target.key);
    try {
      const after = await applyFix(before, target, fileName);
      if (codeRef.current !== before) {
        toast("The code changed while the fix ran, so it wasn't applied.");
        return;
      }
      const name = antiPatternById[target.ruleId].name;
      if (after !== before) commitFix(before, after, { kind: "fix", label: `Fixed: ${name}`, ruleId: target.ruleId }, `Fixed: ${name}`, false);
    } catch {
      toast.error("This fix couldn't be applied to the code.");
    } finally {
      setPending(null);
    }
  }

  async function fixEverything() {
    if (pending) return;
    const before = code;
    setPending("all");
    try {
      await nextPaint();
      const { code: after, applied } = await fixAll(before, { settings, fileName });
      if (codeRef.current !== before) {
        toast("The code changed while fixing, so nothing was applied.");
        return;
      }
      if (applied === 0 || after === before) {
        toast("Nothing here can be fixed automatically.");
        return;
      }
      // Count findings, not edits: a fix can uncover a follow-up that Fix all also handles.
      const count = (source: string) => {
        const checked = analyze(source, { settings, fileName });
        return checked.ok ? checked.findings.length : 0;
      };
      const left = count(after);
      const fixed = count(before) - left;
      const message =
        fixed > 0
          ? `Fixed ${fixed} ${fixed === 1 ? "finding" : "findings"}`
          : `Applied ${applied} ${applied === 1 ? "fix" : "fixes"}`;
      commitFix(
        before,
        after,
        { kind: "fix-all", label: `Fix all: ${message.toLowerCase()}` },
        message,
        true,
        left === 0 ? "No findings left." : `${left} left to review.`,
      );
    } catch {
      toast.error("Fix all couldn't finish.");
    } finally {
      setPending(null);
    }
  }

  useEffect(() => {
    fixRef.current = (finding) => void fixOne(finding);
  });

  function reveal(finding: Finding) {
    const target = currentFinding(finding) ?? finding;
    setView("code");
    requestAnimationFrame(() => editor.current?.reveal(target.from, target.to));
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
        actions: finding.fix ? [{ name: plainMessage(finding.fix.label), apply: () => fixRef.current(finding) }] : [],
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
            <ToggleGroup
              value={[view]}
              onValueChange={(value) => value[0] && setView(value[0] as "code" | "compare")}
              variant="outline"
              size="sm"
              spacing={0}
              aria-label="View"
            >
              <ToggleGroupItem value="code">Code</ToggleGroupItem>
              <ToggleGroupItem value="compare" className="gap-1.5">
                Compare
                {baseline !== null && <span aria-label="has changes" className="size-1.5 rounded-full bg-primary" />}
              </ToggleGroupItem>
            </ToggleGroup>
            <div className="ml-1 flex items-center">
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

        {/* Editor / compare */}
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
          <div className={cn("h-full", view !== "code" && "hidden")}>
            <CodeEditor
              ref={editor}
              value={code}
              onChange={setCode}
              onPasteAll={pastedNewCode}
              diagnostics={diagnostics}
              typescript={typescript}
            />
          </div>
          {view === "compare" &&
            (baseline === null ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                <Columns2 className="size-6 text-muted-foreground" />
                <p className="text-sm font-medium">Nothing to compare yet</p>
                <p className="max-w-sm text-sm text-pretty text-muted-foreground">
                  Apply a fix or use Fix all. The original code then shows next to the refactored code, with every change highlighted.
                </p>
              </div>
            ) : (
              <div className="flex h-full flex-col">
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-2 text-xs text-muted-foreground">
                  <span>
                    {layout === "split" ? "Original on the left, refactored on the right" : "Removed lines in red, added lines in green"}
                  </span>
                  <span className="flex items-center gap-1">
                    <ToggleGroup
                      value={[layout]}
                      onValueChange={(value) => value[0] && setLayout(value[0] as "split" | "unified")}
                      variant="outline"
                      size="sm"
                      spacing={0}
                      aria-label="Compare layout"
                    >
                      <ToggleGroupItem value="split" aria-label="Side by side">
                        <Columns2 />
                      </ToggleGroupItem>
                      <ToggleGroupItem value="unified" aria-label="One column">
                        <Rows2 />
                      </ToggleGroupItem>
                    </ToggleGroup>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        startWith(baseline, fileName, "Restored the original code", { kind: "restore", label: "Restored the original code" })
                      }
                    >
                      <RotateCcw />
                      Restore original
                    </Button>
                  </span>
                </div>
                <div className="min-h-0 flex-1">
                  <CompareView original={baseline} current={code} typescript={typescript} layout={layout} />
                </div>
              </div>
            ))}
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

      {guide ? (
        <GuidePanel
          guide={guide}
          live={liveGuide}
          status={guideStatus}
          done={guideDone}
          onToggleStep={toggleGuideStep}
          onShowInCode={({ from, to }) => {
            setView("code");
            requestAnimationFrame(() => editor.current?.reveal(from, to));
          }}
          onBack={closeGuide}
        />
      ) : (
        <ResultsPanel
          result={result}
          settings={settings}
          checking={stale}
          filter={filter}
          onFilterChange={setFilter}
          pending={pending}
          onReveal={reveal}
          onFix={(finding) => void fixOne(finding)}
          onOpenGuide={openGuide}
          onFixAll={() => void fixEverything()}
          onCopyReport={() => result && void copy(buildReport(fileName, result), "Report copied as Markdown")}
          onShowError={(error) => {
            setView("code");
            requestAnimationFrame(() => editor.current?.reveal(error.offset, error.offset));
          }}
          onLoadExample={() =>
            startWith(tourSample.code, tourSample.fileName, undefined, { kind: "shared", source: "example", label: exampleLabel(tourSample) })
          }
        />
      )}

      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} onChange={updateSettings} />
    </div>
  );
}
