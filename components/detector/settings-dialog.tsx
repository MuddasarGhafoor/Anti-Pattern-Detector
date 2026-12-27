"use client";

import { antiPatterns, type AntiPatternId } from "@/content/anti-patterns";
import { team } from "@/content/team";
import { SeverityDot } from "@/components/severity";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { defaultSettings, type DetectorSettings } from "@/lib/detector/settings";

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: DetectorSettings;
  onChange: (settings: DetectorSettings) => void;
};

/** An on/off switch for each of the 20 anti-patterns. */
export function SettingsDialog({ open, onOpenChange, settings, onChange }: SettingsDialogProps) {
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
            Turn off the anti-patterns you don&apos;t want to check. Saved in this browser.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-8 overflow-y-auto p-4">
          <section className="space-y-4">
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
            Turn all on
          </Button>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
