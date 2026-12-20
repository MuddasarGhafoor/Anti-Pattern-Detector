"use client";

import { BookOpen, ChevronDown } from "lucide-react";
import { cleanSample, memberSamples, patternSamples, tourSample, type Sample } from "@/content/samples";
import { memberById, team } from "@/content/team";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function SampleItem({ sample, hint, onSelect }: { sample: Sample; hint?: string; onSelect: (sample: Sample) => void }) {
  return (
    <DropdownMenuItem onClick={() => onSelect(sample)} className="flex-col items-start gap-0">
      <span>{sample.title}</span>
      {hint && <span className="text-xs text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground/80">{hint}</span>}
    </DropdownMenuItem>
  );
}

/** Loads ready-made code: a mixed sample, each member's five, or any single anti-pattern. */
export function ExamplesMenu({ onSelect }: { onSelect: (sample: Sample) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <BookOpen />
        Examples
        <ChevronDown data-icon="inline-end" className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Start here</DropdownMenuLabel>
          <SampleItem sample={tourSample} hint={tourSample.description} onSelect={onSelect} />
          <SampleItem sample={cleanSample} hint={cleanSample.description} onSelect={onSelect} />
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>All five of a member&apos;s anti-patterns</DropdownMenuLabel>
          {memberSamples.map((sample) => (
            <SampleItem key={sample.id} sample={sample} hint={memberById[sample.owner!].name} onSelect={onSelect} />
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>One anti-pattern at a time</DropdownMenuLabel>
          {team.map((member) => (
            <DropdownMenuSub key={member.id}>
              <DropdownMenuSubTrigger>{member.name}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-64">
                {patternSamples
                  .filter((sample) => sample.owner === member.id)
                  .map((sample) => (
                    <DropdownMenuItem key={sample.id} onClick={() => onSelect(sample)}>
                      {sample.title}
                    </DropdownMenuItem>
                  ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
