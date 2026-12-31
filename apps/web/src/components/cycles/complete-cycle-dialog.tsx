"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useMutation } from "convex/react";
import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { StatusMark } from "@/components/issues/status-mark";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cycleCounts } from "@/lib/cycles";
import { getErrorMessage } from "@/lib/utils";
import type { Cycle } from "@/components/cycles/cycle-dialog";

type Props = {
  cycle: Cycle;
  /** The draft cycle that comes after this one. */
  next: Cycle | undefined;
  /** The open issues this person can see. The cycle can have more. */
  open: IssueRowData[] | undefined;
};

/** Completes the cycle, once it is said where its open issues go. */
export function CompleteCycleDialog({
  isOpen,
  onOpenChange,
  ...props
}: Props & { isOpen: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Mounted with the dialog, so it opens on the usual choice. */}
        <CompleteCycle {...props} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CompleteCycle({ cycle, next, open: issues, onDone }: Props & { onDone: () => void }) {
  const complete = useMutation(api.cycles.complete);
  const [toBacklog, setToBacklog] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const { open: count } = cycleCounts(cycle);
  const hidden = issues ? count - issues.length : 0;
  const goesNext = !!next && !toBacklog;

  async function save() {
    setIsSaving(true);
    try {
      await complete({ cycleId: cycle._id, moveToCycleId: goesNext ? next._id : undefined });
      toast.success(`${cycle.name} completed`);
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to complete the cycle"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Complete {cycle.name}?</DialogTitle>
        <DialogDescription>
          {count === 0 ? "Everything in it is done." : `${count} ${count === 1 ? "issue is" : "issues are"} still open. Where should ${count === 1 ? "it" : "they"} go?`}
        </DialogDescription>
      </DialogHeader>
      {count > 0 && (
        <>
          <fieldset className="grid gap-2">
            <legend className="sr-only">Where the open issues go</legend>
            {next && (
              <Choice checked={!toBacklog} onChange={() => setToBacklog(false)}>
                {next.name}
              </Choice>
            )}
            <Choice checked={!goesNext} onChange={() => setToBacklog(true)}>
              Out of any cycle
            </Choice>
          </fieldset>
          <ul className="-mx-4 max-h-56 overflow-y-auto border-y py-1">
            {issues?.map((issue) => (
              <li key={issue._id} className="flex h-8 items-center gap-2.5 px-4 text-[13px]">
                <StatusMark type={issue.statusType} role={issue.statusRole} label={issue.status} />
                <span className="w-[4.5rem] shrink-0 truncate text-xs text-muted-foreground tabular-nums">{issue.identifier}</span>
                <span className="truncate">{issue.title}</span>
              </li>
            ))}
            {hidden > 0 && (
              <li className="px-4 py-1.5 text-xs text-muted-foreground">
                {hidden} {!!issues?.length && "more "}in teams or projects you can't see. Ask a workspace admin to complete this cycle.
              </li>
            )}
          </ul>
        </>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={save} disabled={isSaving || hidden > 0}>
          {isSaving && <Loader2 className="animate-spin" />}
          Complete cycle
        </Button>
      </DialogFooter>
    </>
  );
}

function Choice({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-[13px] font-medium hover:bg-accent has-checked:border-ring">
      <input type="radio" name="move-to" checked={checked} onChange={onChange} className="size-4 accent-foreground" />
      {children}
    </label>
  );
}
