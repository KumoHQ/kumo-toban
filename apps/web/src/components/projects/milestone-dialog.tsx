"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getErrorMessage } from "@/lib/utils";

type Milestone = { _id: Id<"milestones">; name: string; targetDate?: number };

/** Edits the `milestone` given; adds one to the project where it is "new". Closed when null. */
export function MilestoneDialog({
  projectId,
  milestone,
  onClose,
}: {
  projectId: Id<"projects">;
  milestone: Milestone | "new" | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={milestone !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{milestone === "new" ? "New milestone" : "Edit milestone"}</DialogTitle>
        </DialogHeader>
        {milestone && <MilestoneForm projectId={projectId} milestone={milestone === "new" ? undefined : milestone} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function MilestoneForm({ projectId, milestone, onClose }: { projectId: Id<"projects">; milestone?: Milestone; onClose: () => void }) {
  const create = useMutation(api.projects.createMilestone);
  const update = useMutation(api.projects.updateMilestone);
  const [name, setName] = React.useState(milestone?.name ?? "");
  const [date, setDate] = React.useState(milestone?.targetDate ? new Date(milestone.targetDate) : undefined);
  const [isSaving, setIsSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (milestone) {
        await update({ milestoneId: milestone._id, name: name.trim(), targetDate: date?.getTime() ?? null });
      } else {
        await create({ projectId, name: name.trim(), targetDate: date?.getTime() });
      }
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save the milestone"));
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="milestone-name">Name</Label>
        <Input id="milestone-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </div>
      <div className="grid gap-2">
        <span className="text-sm font-medium">Target date</span>
        <DatePicker label="Target date" value={date} onChange={setDate} placeholder="No date" className="w-full" />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim()}>
          {isSaving && <Loader2 className="animate-spin" />}
          {milestone ? "Save" : "Add milestone"}
        </Button>
      </DialogFooter>
    </form>
  );
}
