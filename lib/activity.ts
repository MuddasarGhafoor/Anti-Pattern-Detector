import { antiPatternIds, type AntiPatternId } from "@/content/anti-patterns";
import { qualityScore } from "@/lib/detector/quality";
import type { AnalysisResult } from "@/lib/detector/types";
import { readJSON, storageKeys, writeJSON } from "@/lib/storage";

/**
 * The history of the code in the detector, kept in this browser: when it was shared (pasted,
 * uploaded or opened), every edit, fix and undo, and the findings and score after each one.
 * The report page reads it.
 */
const SESSION_KEY = storageKeys.session;

/** Kept per session; the oldest events go first (the "shared" event always stays). */
export const MAX_EVENTS = 200;
/** Edits closer together than this become one event... */
const EDIT_PAUSE_MS = 60_000;
/** ...as long as the run of edits is shorter than this. */
const EDIT_RUN_MS = 3 * 60_000;

export type ShareSource = "paste" | "upload" | "example" | "typed" | "saved" | "restored";
export type ActivityKind = "shared" | "edit" | "fix" | "fix-all" | "undo" | "restore" | "settings";

export type Snapshot = {
  /** Findings after the event; null when the editor was empty or the code didn't parse. */
  findings: number | null;
  score: number | null;
  lines: number;
};

export type ActivityEvent = Snapshot & {
  /** When it happened (milliseconds since 1970). */
  at: number;
  /** Edits merged into one event: when the first of them happened. */
  since?: number;
  kind: ActivityKind;
  /** "Pasted code", "Fixed: Unprotected Cookies", "Edited the code". */
  label: string;
  ruleId?: AntiPatternId;
  /** Fixes: how many findings went away. */
  fixed?: number;
};

export type ActivitySession = {
  version: 1;
  fileName: string;
  source: ShareSource;
  sharedAt: number;
  /** The code as it was shared, before any edits or fixes. */
  original: string;
  /** Fingerprint of the code after the last event, to tell if the saved code still belongs to this session. */
  codeHash: string;
  events: ActivityEvent[];
};

/** What the detector reports about one change. */
export type NewEvent = { kind: Exclude<ActivityKind, "shared">; label: string; ruleId?: AntiPatternId };

type Input = { code: string; fileName: string; result: AnalysisResult | null; now: number };

export function snapshotOf(result: AnalysisResult | null): Snapshot {
  if (!result) return { findings: null, score: null, lines: 0 };
  if (!result.ok) return { findings: null, score: null, lines: result.lineCount };
  return { findings: result.findings.length, score: qualityScore(result.findings), lines: result.lineCount };
}

/** A short fingerprint of the code (FNV-1a, 32 bits). */
export function hashCode(text: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function startSession({ code, fileName, result, now }: Input, source: ShareSource, label: string): ActivitySession {
  return {
    version: 1,
    fileName,
    source,
    sharedAt: now,
    original: code,
    codeHash: hashCode(code),
    events: [{ at: now, kind: "shared", label, ...snapshotOf(result) }],
  };
}

/** Adds an event. Edits (and settings changes) in quick succession update the last event instead. */
export function addEvent(session: ActivitySession, event: NewEvent, { code, fileName, result, now }: Input): ActivitySession {
  const snapshot = snapshotOf(result);
  const last = session.events.at(-1);
  const entry: ActivityEvent = { at: now, ...event, ...snapshot };
  if ((event.kind === "fix" || event.kind === "fix-all") && last?.findings != null && snapshot.findings != null) {
    entry.fixed = Math.max(0, last.findings - snapshot.findings);
  }

  let events: ActivityEvent[];
  const merges =
    last &&
    last.kind === event.kind &&
    (event.kind === "edit" || event.kind === "settings") &&
    now - last.at < EDIT_PAUSE_MS &&
    now - (last.since ?? last.at) < EDIT_RUN_MS;
  if (merges) {
    events = [...session.events.slice(0, -1), { ...entry, since: last.since ?? last.at }];
  } else {
    events = [...session.events, entry];
  }
  if (events.length > MAX_EVENTS) events = [events[0], ...events.slice(events.length - (MAX_EVENTS - 1))];
  return { ...session, fileName, codeHash: hashCode(code), events };
}

/** How many findings the automatic fixes removed, minus what undoing them brought back. */
export function fixedAutomatically(session: ActivitySession) {
  let total = 0;
  session.events.forEach((event, index) => {
    if (event.kind === "fix" || event.kind === "fix-all") total += event.fixed ?? 0;
    const before = session.events[index - 1]?.findings;
    if (event.kind === "undo" && before != null && event.findings != null) total -= Math.max(0, event.findings - before);
  });
  return Math.max(0, total);
}

const kinds = new Set<ActivityKind>(["shared", "edit", "fix", "fix-all", "undo", "restore", "settings"]);
const sources = new Set<ShareSource>(["paste", "upload", "example", "typed", "saved", "restored"]);
const isCount = (value: unknown) => value === null || (typeof value === "number" && Number.isFinite(value));

function isEvent(value: unknown): value is ActivityEvent {
  const event = value as ActivityEvent | null;
  return (
    !!event &&
    typeof event.at === "number" &&
    kinds.has(event.kind) &&
    typeof event.label === "string" &&
    isCount(event.findings) &&
    isCount(event.score) &&
    typeof event.lines === "number" &&
    (event.ruleId === undefined || antiPatternIds.includes(event.ruleId))
  );
}

/** The saved session, or null when there is none (or it's from an older version or damaged). */
export function readSession(): ActivitySession | null {
  const value = readJSON(SESSION_KEY) as ActivitySession | null;
  if (
    !value ||
    value.version !== 1 ||
    typeof value.fileName !== "string" ||
    !sources.has(value.source) ||
    typeof value.sharedAt !== "number" ||
    typeof value.original !== "string" ||
    typeof value.codeHash !== "string" ||
    !Array.isArray(value.events) ||
    value.events.length === 0 ||
    !value.events.every(isEvent)
  ) {
    return null;
  }
  return value;
}

export function writeSession(session: ActivitySession | null) {
  writeJSON(SESSION_KEY, session);
}
