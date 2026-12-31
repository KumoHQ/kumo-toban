"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { avatarIndex, CREW_LABELS, type Crew, type Person } from "@/lib/crew";
import { cn, getInitials } from "@/lib/utils";

/**
 * One person: solid with a sun ring when they have the issue, quiet otherwise,
 * a dashed circle for nobody. `solid` is their colour without the ring, away
 * from a crew. Write the name beside it: screen readers skip the initials.
 */
export function PersonAvatar({
  person,
  hasIt,
  solid = hasIt,
  className,
}: {
  person: Person | null;
  hasIt?: boolean;
  solid?: boolean;
  className?: string;
}) {
  const shape = "flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold";
  if (!person) return <span aria-hidden className={cn(shape, "border border-dashed border-input", className)} />;
  const initials = person.name ? getInitials(person.name) : "";
  const tone = solid ? "text-white" : "bg-border text-muted-foreground";
  const style = solid ? { backgroundColor: `var(--avatar-${avatarIndex(person._id)})` } : undefined;
  const ring = hasIt && "ring-[2.5px] ring-primary";
  if (!person.avatarUrl) return <span aria-hidden className={cn(shape, tone, ring, className)} style={style}>{initials}</span>;
  return (
    <Avatar aria-hidden className={cn(shape, ring, "after:hidden", className)}>
      <AvatarImage src={person.avatarUrl} className={cn(!solid && "opacity-60 grayscale")} />
      <AvatarFallback className={cn("text-[length:inherit]", tone)} style={style}>{initials}</AvatarFallback>
    </Avatar>
  );
}

/**
 * Lead, Design, Dev, QA, always in that order. In a `@container` narrower than
 * `@xl` only whoever has the issue is left.
 */
export function CrewStrip({ crew, collapse, className }: { crew: Crew; collapse?: boolean; className?: string }) {
  const lines = crew.slots.map(({ role, person }) => ({
    role,
    text: `${CREW_LABELS[role]}: ${person ? (person.name ?? "Unknown") : "nobody"}${role === crew.holder ? ", has it now" : ""}`,
  }));
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={<span role="img" aria-label={lines.map((l) => l.text).join(". ")} />}
          className={cn("flex shrink-0 items-center gap-[5px]", className)}
        >
          {crew.slots.map(({ role, person }) => (
            <PersonAvatar
              key={role}
              person={person}
              hasIt={role === crew.holder}
              className={cn(collapse && role !== crew.holder && "@max-xl:hidden")}
            />
          ))}
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <div className="flex flex-col gap-0.5">
            {lines.map((l) => (
              <span key={l.role} className={cn(l.role === crew.holder && "font-semibold")}>{l.text}</span>
            ))}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
