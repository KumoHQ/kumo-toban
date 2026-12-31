"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Doc } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Loader2, Plus, Tags } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { RowActions } from "@/components/settings/row-actions";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

type IssueLabel = Pick<Doc<"labels">, "_id" | "name" | "color">;

const COLOURS = {
  "#EF4444": "Red",
  "#F97316": "Orange",
  "#EAB308": "Yellow",
  "#22C55E": "Green",
  "#06B6D4": "Cyan",
  "#3B82F6": "Blue",
  "#8B5CF6": "Violet",
  "#EC4899": "Pink",
  "#6B7280": "Gray",
};

export default function LabelsSettingsPage() {
  const { workspaceId, role } = useWorkspace();
  const labels = useQuery(api.labels.list, { workspaceId });
  const remove = useMutation(api.labels.remove);
  const [editing, setEditing] = React.useState<IssueLabel | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<IssueLabel | null>(null);
  const canEdit = role !== "viewer";

  async function handleDelete() {
    if (!deleting) return;
    try {
      await remove({ labelId: deleting._id });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete the label"));
    }
    setDeleting(null);
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="Labels" description="Tags for issues, the same in every team. People filter lists and boards by them.">
        {canEdit && (
          <Button onClick={() => setEditing("new")}>
            <Plus />
            New label
          </Button>
        )}
      </SettingsHeading>

      {!labels ? (
        <Skeleton className="h-36 w-full" />
      ) : labels.length === 0 ? (
        <EmptyState icon={Tags} title="No labels yet" description="Add one for each kind of work people look for, such as Billing or Accessibility." />
      ) : (
        <ul className="divide-y border-y">
          {labels.map((label) => (
            <li key={label._id} className="flex h-12 items-center gap-3 text-[13px]">
              <span aria-hidden className="mx-1 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: label.color }} />
              <span className="min-w-0 flex-1 truncate font-medium">{label.name}</span>
              {canEdit && (
                <RowActions
                  name={label.name}
                  onEdit={() => setEditing(label)}
                  onDelete={role === "member" ? undefined : () => setDeleting(label)}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "New label" : "Edit label"}</DialogTitle>
          </DialogHeader>
          {editing && <LabelForm label={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        title={`Delete ${deleting?.name}?`}
        description="It comes off every issue that has it. It cannot be undone."
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

function LabelForm({ label, onClose }: { label?: IssueLabel; onClose: () => void }) {
  const { workspaceId } = useWorkspace();
  const create = useMutation(api.labels.create);
  const update = useMutation(api.labels.update);
  const [name, setName] = React.useState(label?.name ?? "");
  const [colour, setColour] = React.useState(label?.color ?? "#3B82F6");
  const [isSaving, setIsSaving] = React.useState(false);
  // A label made through the API can have a colour that is not one of these.
  const colours = label && !(label.color.toUpperCase() in COLOURS) ? { ...COLOURS, [label.color]: "Its color now" } : COLOURS;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (label) await update({ labelId: label._id, name: name.trim(), color: colour });
      else await create({ workspaceId, name: name.trim(), color: colour });
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save the label"));
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="label-name">Name</Label>
        <Input id="label-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="off" />
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm leading-none font-medium">Color</legend>
        <div className="-mx-1 flex flex-wrap">
          {Object.entries(colours).map(([value, colourName]) => (
            <label key={value} title={colourName} className="cursor-pointer p-1">
              <input
                type="radio"
                name="label-colour"
                value={value}
                aria-label={colourName}
                checked={value.toUpperCase() === colour.toUpperCase()}
                onChange={() => setColour(value)}
                className="peer sr-only"
              />
              <span
                className="block size-6 rounded-full ring-offset-2 ring-offset-background peer-checked:ring-2 peer-checked:ring-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ring"
                style={{ backgroundColor: value }}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim()}>
          {isSaving && <Loader2 className="animate-spin" />}
          {label ? "Save" : "Add label"}
        </Button>
      </DialogFooter>
    </form>
  );
}
