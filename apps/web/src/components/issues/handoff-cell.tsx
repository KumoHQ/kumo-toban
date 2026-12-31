import { Check } from "lucide-react";
import type { Role } from "@kumo-toban/backend/convex/lib/roles";
import { CREW_LABELS, type Person } from "@/lib/crew";
import type { HandoffStep } from "@/lib/handoff";
import { cn } from "@/lib/utils";
import { PersonAvatar } from "@/components/issues/crew-strip";

export function handoffCell(hasIt: boolean) {
  return cn(
    "flex min-w-0 flex-col gap-1.5 rounded-md border border-transparent p-2 text-left text-xs text-muted-foreground transition-colors",
    hasIt && "border-selected-border bg-selected text-selected-foreground",
  );
}

/** One Role on the handoff strip: who holds it, and how far the issue is with them. */
export function HandoffCellContent({
  role,
  person,
  stage,
  text,
}: {
  role: Role;
  person: Person | null;
  stage?: HandoffStep["stage"];
  text?: string | null;
}) {
  const hasIt = stage === "now";
  return (
    <>
      <span className={cn("flex items-center justify-between", hasIt && "font-semibold")}>
        {CREW_LABELS[role]}
        {stage === "past" && <Check className="size-3.5 text-(--success)" strokeWidth={2.5} />}
      </span>
      <span className="flex min-w-0 items-center gap-1.5">
        <PersonAvatar person={person} hasIt={hasIt} className={cn(hasIt && "ring-0")} />
        <span className={cn("truncate text-[13px]", person && (hasIt || stage === "past") && "font-medium text-foreground")}>
          {person ? (person.name ?? "Unknown") : "Nobody"}
        </span>
      </span>
      <span className="truncate">{text ?? "\u00a0"}</span>
    </>
  );
}
