"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

export type Cycle = FunctionReturnType<typeof api.cycles.list>[number];

/** Creates a draft cycle and opens it, or edits the `cycle` given. */
export function CycleDialog({ cycle, open, onOpenChange }: { cycle?: Cycle; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{cycle ? "Edit cycle" : "New cycle"}</DialogTitle>
          {!cycle && <DialogDescription>It is a draft until you start it, so there is time to add issues first.</DialogDescription>}
        </DialogHeader>
        {/* Mounted with the dialog, so it opens with what the cycle is now. */}
        <CycleForm cycle={cycle} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CycleForm({ cycle, onDone }: { cycle?: Cycle; onDone: () => void }) {
  const { workspaceId, slug } = useWorkspace();
  const router = useRouter();
  const create = useMutation(api.cycles.create);
  const update = useMutation(api.cycles.update);
  const [name, setName] = React.useState(cycle?.name ?? "");
  const [start, setStart] = React.useState(cycle && new Date(cycle.startDate));
  const [end, setEnd] = React.useState(cycle && new Date(cycle.endDate));
  const [isSaving, setIsSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!start || !end) return;
    setIsSaving(true);
    try {
      const fields = { name: name.trim(), startDate: start.getTime(), endDate: end.getTime() };
      if (cycle) {
        await update({ cycleId: cycle._id, ...fields });
      } else {
        const cycleId = await create({ workspaceId, ...fields });
        router.push(`/${slug}/cycles/${cycleId}` as any);
      }
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error, cycle ? "Failed to save the cycle" : "Failed to create the cycle"));
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="cycle-name">Name</Label>
        <Input id="cycle-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <span className="text-sm font-medium">First day</span>
          <DatePicker label="First day" value={start} onChange={setStart} className="w-full" />
        </div>
        <div className="grid gap-2">
          <span className="text-sm font-medium">Last day</span>
          <DatePicker label="Last day" value={end} onChange={setEnd} className="w-full" />
        </div>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim() || !start || !end}>
          {isSaving && <Loader2 className="animate-spin" />}
          {cycle ? "Save" : "Create cycle"}
        </Button>
      </DialogFooter>
    </form>
  );
}
