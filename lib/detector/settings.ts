import type { AntiPatternId } from "@/content/anti-patterns";

/**
 * Thresholds for the size-based anti-patterns. Each one flags code *above* the limit.
 * Defaults come from the research the course list is based on:
 * - ReactSniffer (Ferreira & Valente, 2023) empirical thresholds for React components and files.
 * - Saboury et al. (2017) / the Airbnb style guide for line length.
 */
export type DetectorSettings = {
  maxLineLength: number;
  largeComponentLines: number;
  largeComponentMethods: number;
  maxProps: number;
  largeFileLines: number;
  largeFileComponents: number;
  largeFileImports: number;
  maxBooleanStates: number;
  /** Anti-patterns switched off by the user. */
  disabled: AntiPatternId[];
};

export const defaultSettings: DetectorSettings = {
  maxLineLength: 100,
  largeComponentLines: 128,
  largeComponentMethods: 4,
  maxProps: 13,
  largeFileLines: 218,
  largeFileComponents: 2,
  largeFileImports: 20,
  maxBooleanStates: 2,
  disabled: [],
};

export type ThresholdKey = Exclude<keyof DetectorSettings, "disabled">;

/** Labels and ranges for the settings dialog. */
export const thresholdFields: {
  key: ThresholdKey;
  label: string;
  hint: string;
  min: number;
  max: number;
}[] = [
  { key: "maxLineLength", label: "Longest line", hint: "Characters per line before a line counts as lengthy.", min: 40, max: 300 },
  { key: "largeComponentLines", label: "Component lines", hint: "Lines in one component before it counts as large.", min: 10, max: 1000 },
  { key: "largeComponentMethods", label: "Component methods", hint: "Methods or handler functions in one component.", min: 1, max: 50 },
  { key: "maxProps", label: "Props per component", hint: "Props a component can take before it has too many.", min: 2, max: 50 },
  { key: "largeFileLines", label: "File lines", hint: "Lines in one file before it counts as large.", min: 20, max: 5000 },
  { key: "largeFileComponents", label: "Components per file", hint: "Components in one file before it counts as large.", min: 1, max: 20 },
  { key: "largeFileImports", label: "Imports per file", hint: "Imported names in one file before it counts as large.", min: 2, max: 100 },
  { key: "maxBooleanStates", label: "Boolean states", hint: "Boolean state values in one component.", min: 1, max: 10 },
];

/** Keeps saved settings valid even if they were edited by hand or came from an older version. */
export function normalizeSettings(value: unknown): DetectorSettings {
  const settings = { ...defaultSettings };
  if (!value || typeof value !== "object") return settings;
  const input = value as Record<string, unknown>;

  for (const field of thresholdFields) {
    const raw = input[field.key];
    if (typeof raw === "number" && Number.isFinite(raw)) {
      settings[field.key] = Math.min(field.max, Math.max(field.min, Math.round(raw)));
    }
  }
  if (Array.isArray(input.disabled)) {
    settings.disabled = input.disabled.filter((id): id is AntiPatternId => typeof id === "string");
  }
  return settings;
}
