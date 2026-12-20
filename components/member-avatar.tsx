import type { Member } from "@/content/team";
import { cn } from "@/lib/utils";

/** A member's initials in a circle (no photos, so every member looks the same). */
export function MemberAvatar({ member, className }: { member: Member; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-full border bg-secondary font-mono text-xs font-medium text-secondary-foreground",
        className,
      )}
    >
      {member.initials}
    </span>
  );
}
