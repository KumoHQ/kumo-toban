"use client";

import { ROLES, type Role } from "@kumo-toban/backend/convex/lib/roles";
import { Checkbox } from "@/components/ui/checkbox";
import { CREW_LABELS } from "@/lib/crew";
import { cn } from "@/lib/utils";

const WORK: Record<Role, string> = { productLead: "Writes the brief", designer: "Draws it", developer: "Builds it", qa: "Tests it" };

/** Asks who works on a new team's issues. The team gets a state for each of them, so it needs at least one. */
export function RoleCards({ value, onChange, disabled }: { value: Role[]; onChange: (roles: Role[]) => void; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} className={cn("min-w-0", disabled && "opacity-50")}>
      <legend className="mb-2 text-sm leading-none font-medium">Who works on an issue?</legend>
      <div className="grid grid-cols-2 gap-2">
        {ROLES.map((role) => (
          <label
            key={role}
            className={cn(
              "flex h-14 items-center gap-2.5 rounded-md border border-input px-3 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring",
              !disabled && "cursor-pointer hover:bg-accent",
            )}
          >
            <Checkbox
              checked={value.includes(role)}
              disabled={disabled}
              onCheckedChange={(checked) => onChange(checked ? [...value, role] : value.filter((r) => r !== role))}
              className="focus-visible:ring-0 focus-visible:ring-offset-0 disabled:opacity-100"
            />
            <span className="min-w-0 text-[13px] leading-[18px]">
              <span className="block font-medium">{CREW_LABELS[role]}</span>
              <span className="block truncate text-muted-foreground">{WORK[role]}</span>
            </span>
          </label>
        ))}
      </div>
      <p className={cn("mt-2 text-xs text-muted-foreground", value.length === 0 && "text-destructive")}>
        {value.length === 0
          ? "Tick at least one, so that somebody has each issue."
          : "An issue passes between these people in order. Untick any your team does not have."}
      </p>
    </fieldset>
  );
}
