/** What the site keeps in this browser's localStorage. */
export const storageKeys = {
  /** The code in the detector and its file name. */
  code: "apd-code",
  settings: "apd-settings",
  /** The history of the code, for the report page. */
  session: "apd-session",
  /** Guide steps marked done. */
  guides: "apd-guides",
} as const;

/** Small JSON helpers for localStorage that never throw (private mode, full storage, bad data). */
export function readJSON(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

export function writeJSON(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full or blocked; the app still works without saving.
  }
}
