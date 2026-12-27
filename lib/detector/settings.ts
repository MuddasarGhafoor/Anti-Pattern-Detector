import { antiPatternIds, type AntiPatternId } from "@/content/anti-patterns";

export type DetectorSettings = {
  /** Anti-patterns switched off by the user. */
  disabled: AntiPatternId[];
};

export const defaultSettings: DetectorSettings = { disabled: [] };

/** Keeps saved settings valid even if they were edited by hand or came from an older version. */
export function normalizeSettings(value: unknown): DetectorSettings {
  const disabled = (value as { disabled?: unknown } | null)?.disabled;
  if (!Array.isArray(disabled)) return defaultSettings;
  return { disabled: antiPatternIds.filter((id) => disabled.includes(id)) };
}
