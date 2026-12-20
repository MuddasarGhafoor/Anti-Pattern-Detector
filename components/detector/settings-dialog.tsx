"use client";

import { useState } from "react";
import { antiPatterns, type AntiPatternId } from "@/content/anti-patterns";
import { team } from "@/content/team";
import { SeverityDot } from "@/components/severity";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { defaultSettings, thresholdFields, type DetectorSettings, type ThresholdKey } from "@/lib/detector/settings";

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: DetectorSettings;
  onChange: (settings: DetectorSettings) => void;
};

/** A number field that keeps what's typed until it loses focus, then clamps it to the allowed range. */
function ThresholdInput({
  field,
  value,
  onCommit,
}: {
  field: (typeof thresholdFields)[number];
  value: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [shown, setShown] = useState(value);
  const id = `threshold-${field.key}`;

  // The value changed from outside (Reset to defaults): show it.
  if (shown !== value) {
    setShown(value);
    setDraft(String(value));
  }

  function commit() {
    const parsed = Number.parseInt(draft, 10);
    const next = Number.isFinite(parsed) ? Math.min(field.max, Math.max(field.min, parsed)) : value;
    setDraft(String(next));
    if (next !== value) onCommit(next);
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{field.label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={field.min}
        max={field.max}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
        }}
        className="font-mono"
      />
      <p className="text-xs text-muted-foreground">{field.hint}</p>
    </div>
  );
}

/** Thresholds for the size rules and an on/off switch for each of the 20 anti-patterns. */
export function SettingsDialog({ open, onOpenChange, settings, onChange }: SettingsDialogProps) {
  const setThreshold = (key: ThresholdKey, value: number) => onChange({ ...settings, [key]: value });
  const setEnabled = (id: AntiPatternId, enabled: boolean) =>
    onChange({
      ...settings,
      disabled: enabled ? settings.disabled.filter((item) => item !== id) : [...settings.disabled, id],
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0 sm:max-w-2xl">
        <DialogHeader className="border-b p-4 pr-12">
          <DialogTitle>Detector settings</DialogTitle>
          <DialogDescription>
            Limits for the size-based anti-patterns, and which anti-patterns to check. Saved in this browser.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-8 overflow-y-auto p-4">
          <section className="space-y-4">
            <div>
              <h3 className="text-sm font-medium">Limits</h3>
              <p className="text-xs text-muted-foreground">
                Defaults follow ReactSniffer&apos;s thresholds and the Airbnb style guide. Code above a limit is flagged.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {thresholdFields.map((field) => (
                <ThresholdInput
                  key={field.key}
                  field={field}
                  value={settings[field.key]}
                  onCommit={(value) => setThreshold(field.key, value)}
                />
              ))}
            </div>
          </section>

          <section className="space-y-4">
            <div>
              <h3 className="text-sm font-medium">Anti-patterns to check</h3>
              <p className="text-xs text-muted-foreground">Turn off the ones you don&apos;t want to see.</p>
            </div>
            <div className="grid gap-6 sm:grid-cols-2">
              {team.map((member) => (
                <div key={member.id} className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">{member.name}</p>
                  <ul className="space-y-1">
                    {antiPatterns
                      .filter((pattern) => pattern.owner === member.id)
                      .map((pattern) => {
                        const id = `rule-${pattern.id}`;
                        return (
                          <li key={pattern.id} className="flex items-center justify-between gap-3 rounded-md py-1">
                            <Label htmlFor={id} className="flex items-center gap-2 font-normal">
                              <SeverityDot severity={pattern.severity} />
                              {pattern.name}
                            </Label>
                            <Switch
                              id={id}
                              checked={!settings.disabled.includes(pattern.id)}
                              onCheckedChange={(checked) => setEnabled(pattern.id, checked)}
                            />
                          </li>
                        );
                      })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>

        <DialogFooter className="mx-0 mb-0">
          <Button variant="outline" onClick={() => onChange(defaultSettings)}>
            Reset to defaults
          </Button>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
