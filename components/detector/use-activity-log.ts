"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  addEvent,
  hashCode,
  readSession,
  startSession,
  writeSession,
  type ActivitySession,
  type NewEvent,
  type ShareSource,
} from "@/lib/activity";
import type { DetectorSettings } from "@/lib/detector/settings";
import type { AnalysisResult } from "@/lib/detector/types";

/** What the next change to the code is: a fresh start, going back to earlier code, or a fix, undo and so on. */
export type PendingChange =
  | { kind: "shared"; source: ShareSource; label: string }
  | { kind: "resume"; session: ActivitySession; label: string }
  | NewEvent;

/** How the code on screen got there when the page opened. */
export type Arrival = {
  source: ShareSource;
  label: string;
  /** Opened from a `?example=` link: always starts a new history. */
  fresh: boolean;
};

type Checked = { code: string; fileName: string; settings: DetectorSettings; result: AnalysisResult | null };

/** A change that doesn't show up in the code within this time was cancelled (for example, Undo with nothing to undo). */
const PENDING_MS = 5000;

/**
 * Keeps the history of the code for the report page: when it was shared, and every edit, fix
 * and undo with the findings after it. Call `expect()` right before a change to say what it is;
 * any other change is an edit.
 */
export function useActivityLog(analysis: Checked, arrival: Arrival) {
  const pending = useRef<{ change: PendingChange; at: number } | null>(null);
  const seen = useRef<{ code: string; settings: DetectorSettings } | null>(null);
  const session = useRef<ActivitySession | null>(null);
  /** The history saved before this visit; undefined until it's read. */
  const saved = useRef<ActivitySession | null | undefined>(undefined);

  useEffect(() => {
    const now = Date.now();
    const change = pending.current && now - pending.current.at < PENDING_MS ? pending.current.change : null;
    const last = seen.current;
    if (!change && last && last.code === analysis.code && last.settings === analysis.settings) return;
    pending.current = null;
    seen.current = { code: analysis.code, settings: analysis.settings };

    if (saved.current === undefined) {
      saved.current = readSession();
      session.current = saved.current;
    }
    const input = { code: analysis.code, fileName: analysis.fileName, result: analysis.result, now };
    let next = session.current;

    if (!analysis.code.trim()) {
      // An empty editor ends the history; the next code starts a new one.
      next = null;
    } else if (change?.kind === "shared") {
      next = startSession(input, change.source, change.label);
    } else if (change?.kind === "resume") {
      next = addEvent(change.session, { kind: "restore", label: change.label }, input);
    } else if (!last) {
      // The page just opened: carry on with the saved history if it belongs to this code.
      if (arrival.fresh || !next || next.codeHash !== hashCode(analysis.code)) next = startSession(input, arrival.source, arrival.label);
    } else if (!next) {
      next = startSession(input, "typed", "Typed new code");
    } else if (change) {
      next = addEvent(next, change, input);
    } else if (last.code === analysis.code) {
      next = addEvent(next, { kind: "settings", label: "Changed the settings" }, input);
    } else {
      next = addEvent(next, { kind: "edit", label: "Edited the code" }, input);
    }

    session.current = next;
    writeSession(next);
  }, [analysis, arrival]);

  return useMemo(
    () => ({
      /** Says what the next change to the code is (call it right before making the change). */
      expect(change: PendingChange) {
        pending.current = { change, at: Date.now() };
      },
      /** The history as it is now. */
      current: () => session.current,
      /** The history saved before this visit (to bring it back with the user's code). */
      saved: () => saved.current ?? null,
    }),
    [],
  );
}
