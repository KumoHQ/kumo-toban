"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Doc, Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { ROLES, type Role } from "@kumo-toban/backend/convex/lib/roles";
import { useMutation } from "convex/react";
import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import type { WorkflowStateType } from "@/components/issues/issue-ads";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { CREW_LABELS } from "@/lib/crew";
import { cn, getErrorMessage } from "@/lib/utils";

/** What a state counts as when progress is added up. */
export const STATE_KINDS: Record<WorkflowStateType, string> = { unstarted: "Not started", started: "Started", completed: "Finished", cancelled: "Dropped" };

type State = Pick<Doc<"workflowStates">, "_id" | "name" | "type" | "role">;

/** Edits the `state` given; adds one to the team where it is "new". Closed when null. */
export function StateDialog({ teamId, state, onClose }: { teamId: Id<"teams">; state: State | "new" | null; onClose: () => void }) {
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{state === "new" ? "New state" : "Edit state"}</DialogTitle>
        </DialogHeader>
        {state && <StateForm teamId={teamId} state={state === "new" ? undefined : state} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function StateForm({ teamId, state, onClose }: { teamId: Id<"teams">; state?: State; onClose: () => void }) {
  const create = useMutation(api.workflows.create);
  const update = useMutation(api.workflows.update);
  const [name, setName] = React.useState(state?.name ?? "");
  const [type, setType] = React.useState<WorkflowStateType>(state?.type ?? "started");
  const [role, setRole] = React.useState<Role | null>(state?.role ?? null);
  const [isSaving, setIsSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (state) await update({ stateId: state._id, name, type, role });
      else await create({ teamId, name, type, role: role ?? undefined });
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save the state"));
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="state-name">Name</Label>
        <Input id="state-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        {state && <p className="text-xs text-muted-foreground">Its issues and saved views follow a new name.</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid content-start gap-2">
          <span className="text-sm font-medium">Counts as</span>
          <Select value={type} onValueChange={(v) => setType(v as WorkflowStateType)}>
            <SelectTrigger className="w-full text-[13px]" aria-label="Counts as">
              {STATE_KINDS[type]}
            </SelectTrigger>
            <SelectContent className="p-1">
              {Object.entries(STATE_KINDS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid content-start gap-2">
          <span className="text-sm font-medium">Who has it</span>
          <HolderSelect value={role} onChange={setRole} label="Who has it" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Progress of projects and cycles is added up from what each state counts as. Dropped issues are left out of it.
      </p>
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim()}>
          {isSaving && <Loader2 className="animate-spin" />}
          {state ? "Save" : "Add state"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Picks the Role that has an issue while it is in a state, or nobody (null). */
export function HolderSelect({ value, onChange, label }: { value: Role | null; onChange: (role: Role | null) => void; label: string }) {
  return (
    <Select value={value ?? "nobody"} onValueChange={(v) => onChange(v === "nobody" ? null : (v as Role))}>
      <SelectTrigger className="w-full text-[13px]" aria-label={label}>
        <span className={cn(!value && "text-muted-foreground")}>{value ? CREW_LABELS[value] : "Nobody"}</span>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="p-1">
        <SelectItem value="nobody">Nobody</SelectItem>
        {ROLES.map((role) => (
          <SelectItem key={role} value={role}>
            {CREW_LABELS[role]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
