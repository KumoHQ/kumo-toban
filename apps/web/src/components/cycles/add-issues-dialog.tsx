"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { PriorityIcon } from "@/components/issues/priority-icon";
import { StatusMark } from "@/components/issues/status-mark";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";
import type { Cycle } from "@/components/cycles/cycle-dialog";

const MAX_SHOWN = 100;

/** Picks open issues that are in no cycle yet, and puts them in this one. */
export function AddIssuesDialog({ cycle, open, onOpenChange }: { cycle: Cycle; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add issues to {cycle.name}</DialogTitle>
          <DialogDescription>Open issues that are not in a cycle yet.</DialogDescription>
        </DialogHeader>
        <IssuePicker cycle={cycle} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function IssuePicker({ cycle, onDone }: { cycle: Cycle; onDone: () => void }) {
  const { workspaceId } = useWorkspace();
  const issues = useQuery(api.issues.list, { workspaceId });
  const add = useMutation(api.cycles.addIssues);
  const [search, setSearch] = React.useState("");
  const [picked, setPicked] = React.useState<Id<"issues">[]>([]);
  const [isAdding, setIsAdding] = React.useState(false);

  const words = search.trim().toLowerCase();
  const free = (issues ?? []).filter((i) => !i.cycleId && i.statusType !== "completed" && i.statusType !== "cancelled");
  const found = free.filter((i) => `${i.identifier} ${i.title}`.toLowerCase().includes(words));
  // Someone else can finish, delete or plan an issue after it is picked here.
  const chosen = free.filter((i) => picked.includes(i._id)).map((i) => i._id);

  async function addPicked() {
    setIsAdding(true);
    try {
      await add({ cycleId: cycle._id, issueIds: chosen });
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to add the issues"));
      setIsAdding(false);
    }
  }

  return (
    <>
      <Input aria-label="Search issues" placeholder="Search issues" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
      <div className="-mx-4 h-80 overflow-y-auto border-y">
        {issues === undefined ? (
          <Loader2 role="img" aria-label="Loading" className="mx-auto mt-10 size-5 animate-spin text-muted-foreground" />
        ) : found.length === 0 ? (
          <p className="px-4 py-10 text-center text-muted-foreground">{words ? "No issues match." : "Every open issue is in a cycle."}</p>
        ) : (
          <>
            {found.slice(0, MAX_SHOWN).map((issue) => (
              <label key={issue._id} className="flex h-9 cursor-pointer items-center gap-2.5 px-4 text-[13px] hover:bg-accent">
                <Checkbox
                  checked={picked.includes(issue._id)}
                  onCheckedChange={(checked) => setPicked(checked ? [...picked, issue._id] : picked.filter((id) => id !== issue._id))}
                />
                <PriorityIcon priority={issue.priority} />
                <span className="w-[4.5rem] shrink-0 truncate text-xs text-muted-foreground tabular-nums">{issue.identifier}</span>
                <StatusMark type={issue.statusType} role={issue.statusRole} label={issue.status} />
                <span className="truncate">{issue.title}</span>
              </label>
            ))}
            {found.length > MAX_SHOWN && (
              <p className="px-4 py-3 text-xs text-muted-foreground">{found.length - MAX_SHOWN} more. Search to find them.</p>
            )}
          </>
        )}
      </div>
      <DialogFooter>
        <Button onClick={addPicked} disabled={isAdding || chosen.length === 0}>
          {isAdding && <Loader2 className="animate-spin" />}
          {chosen.length === 0 ? "Add issues" : `Add ${chosen.length} issue${chosen.length === 1 ? "" : "s"}`}
        </Button>
      </DialogFooter>
    </>
  );
}
