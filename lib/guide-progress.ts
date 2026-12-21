import { readJSON, storageKeys, writeJSON } from "@/lib/storage";

/** Which guide steps the user ticked off, by guide id (kept in this browser). */
const PROGRESS_KEY = storageKeys.guides;
/** Guides remembered; the oldest are dropped. */
const MAX_GUIDES = 40;

function readAll(): Record<string, string[]> {
  const value = readJSON(PROGRESS_KEY);
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries = Object.entries(value as Record<string, unknown>).filter(
    (entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every((title) => typeof title === "string"),
  );
  return Object.fromEntries(entries);
}

/** Titles of the steps marked done in a guide. */
export function readProgress(id: string): string[] {
  return readAll()[id] ?? [];
}

export function writeProgress(id: string, done: string[]) {
  const all = readAll();
  delete all[id];
  if (done.length) all[id] = done;
  const entries = Object.entries(all);
  writeJSON(PROGRESS_KEY, Object.fromEntries(entries.slice(Math.max(0, entries.length - MAX_GUIDES))));
}
