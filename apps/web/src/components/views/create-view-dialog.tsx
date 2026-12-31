"use client";

import * as React from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { cn, getErrorMessage } from "@/lib/utils";
import { useWorkspace } from "@/components/workspace-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";

const VIEW_COLORS = [
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
] as const;

const GROUP_BY_OPTIONS = [
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
  { value: "assignee", label: "Assignee" },
  { value: "none", label: "None" },
] as const;

const SORT_BY_OPTIONS = [
  { value: "priority", label: "Priority" },
  { value: "dueDate", label: "Due Date" },
  { value: "created", label: "Created" },
  { value: "updated", label: "Updated" },
] as const;

interface CreateViewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editView?: {
    _id: string;
    name: string;
    description?: string;
    color: string;
    teamId?: string;
    filters: {
      status: string[];
      priority: string[];
      assigneeId: string[];
      labelId: string[];
    };
    groupBy: string;
    sortBy: string;
    isShared: boolean;
  };
  defaultFilters?: {
    status: string[];
    priority: string[];
    assigneeId: string[];
    labelId: string[];
  };
  defaultTeamId?: string;
  defaultGroupBy?: string;
  defaultSortBy?: string;
}

type FormState = {
  name: string;
  description: string;
  color: string;
  teamId: string;
  groupBy: string;
  sortBy: string;
  isShared: string;
};

const emptyForm: FormState = {
  name: "",
  description: "",
  color: VIEW_COLORS[5],
  teamId: "__all",
  groupBy: "status",
  sortBy: "priority",
  isShared: "false",
};

export function CreateViewDialog({
  open,
  onOpenChange,
  editView,
  defaultFilters,
  defaultTeamId,
  defaultGroupBy,
  defaultSortBy,
}: CreateViewDialogProps) {
  const { workspaceId } = useWorkspace();
  const teams = useQuery(api.teams.list, { workspaceId });
  const createView = useMutation(api.views.create);
  const updateView = useMutation(api.views.update);

  const [form, setForm] = React.useState<FormState>(emptyForm);
  const [isSaving, setIsSaving] = React.useState(false);

  const isEditing = !!editView;

  // Reset form when dialog opens
  React.useEffect(() => {
    if (!open) return;

    if (editView) {
      setForm({
        name: editView.name,
        description: editView.description ?? "",
        color: editView.color,
        teamId: editView.teamId ?? "__all",
        groupBy: editView.groupBy,
        sortBy: editView.sortBy,
        isShared: editView.isShared ? "true" : "false",
      });
    } else {
      setForm({
        ...emptyForm,
        teamId: defaultTeamId ?? "__all",
        groupBy: defaultGroupBy ?? "status",
        sortBy: defaultSortBy ?? "priority",
      });
    }
  }, [open, editView, defaultTeamId, defaultGroupBy, defaultSortBy]);

  function resetForm() {
    setForm(emptyForm);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return;

    setIsSaving(true);
    try {
      if (isEditing) {
        await updateView({
          viewId: editView._id as Id<"views">,
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          color: form.color,
          groupBy: form.groupBy as "status" | "priority" | "assignee" | "none",
          sortBy: form.sortBy as
            | "priority"
            | "dueDate"
            | "created"
            | "updated",
          isShared: form.isShared === "true",
        });
        toast.success("View updated");
      } else {
        const filters = defaultFilters ?? {
          status: [],
          priority: [],
          assigneeId: [],
          labelId: [],
        };
        const teamId =
          form.teamId !== "__all"
            ? (form.teamId as Id<"teams">)
            : defaultTeamId
              ? (defaultTeamId as Id<"teams">)
              : undefined;

        await createView({
          workspaceId,
          teamId,
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          color: form.color,
          filters,
          groupBy: form.groupBy as "status" | "priority" | "assignee" | "none",
          sortBy: form.sortBy as
            | "priority"
            | "dueDate"
            | "created"
            | "updated",
          isShared: form.isShared === "true",
        });
        toast.success(`View "${form.name.trim()}" created`);
      }

      resetForm();
      onOpenChange(false);
    } catch (error) {
      const message = getErrorMessage(
        error,
        isEditing ? "Failed to update view" : "Failed to create view"
      );
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen) resetForm();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit view" : "Create view"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Update the settings for this saved view."
              : "Save the current filters as a reusable view."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid gap-4">
          {/* Name */}
          <div className="grid gap-2">
            <Label htmlFor="view-name">Name</Label>
            <Input
              id="view-name"
              value={form.name}
              onChange={(e) =>
                setForm((f) => ({ ...f, name: e.target.value }))
              }
              placeholder="My view"
              required
            />
          </div>

          {/* Description */}
          <div className="grid gap-2">
            <Label htmlFor="view-description">Description</Label>
            <Input
              id="view-description"
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              placeholder="Optional description..."
            />
          </div>

          {/* Color */}
          <div className="grid gap-2">
            <Label>Color</Label>
            <div className="flex items-center gap-2">
              {VIEW_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={cn(
                    "size-6 rounded-full transition-all",
                    form.color === c
                      ? "ring-2 ring-offset-2 ring-ring ring-offset-background"
                      : "hover:scale-110"
                  )}
                  style={{ backgroundColor: c }}
                  onClick={() => setForm((f) => ({ ...f, color: c }))}
                />
              ))}
            </div>
          </div>

          {/* Team & Visibility row */}
          <div className="grid grid-cols-2 gap-4">
            {/* Team */}
            <div className="grid gap-2">
              <Label>Team</Label>
              <Select
                value={form.teamId}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, teamId: v as string }))
                }
              >
                <SelectTrigger className="w-full">
                  {form.teamId === "__all"
                    ? "All teams"
                    : teams?.find((t: { _id: string; name: string }) => t._id === form.teamId)?.name ??
                      "Select team"}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all">All teams</SelectItem>
                  {teams?.map((team: { _id: string; name: string }) => (
                    <SelectItem key={team._id} value={team._id}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Visibility */}
            <div className="grid gap-2">
              <Label>Visibility</Label>
              <Select
                value={form.isShared}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, isShared: v as string }))
                }
              >
                <SelectTrigger className="w-full">
                  {form.isShared === "true" ? "Everyone" : "Only me"}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="false">Only me</SelectItem>
                  <SelectItem value="true">Everyone</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Group by & Sort by row */}
          <div className="grid grid-cols-2 gap-4">
            {/* Group by */}
            <div className="grid gap-2">
              <Label>Group by</Label>
              <Select
                value={form.groupBy}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, groupBy: v as string }))
                }
              >
                <SelectTrigger className="w-full">
                  {GROUP_BY_OPTIONS.find((o) => o.value === form.groupBy)
                    ?.label ?? "Status"}
                </SelectTrigger>
                <SelectContent>
                  {GROUP_BY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Sort by */}
            <div className="grid gap-2">
              <Label>Sort by</Label>
              <Select
                value={form.sortBy}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, sortBy: v as string }))
                }
              >
                <SelectTrigger className="w-full">
                  {SORT_BY_OPTIONS.find((o) => o.value === form.sortBy)
                    ?.label ?? "Priority"}
                </SelectTrigger>
                <SelectContent>
                  {SORT_BY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <DialogClose
              render={<Button variant="outline" />}
              onClick={() => {
                resetForm();
              }}
            >
              Cancel
            </DialogClose>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="animate-spin" />
                  Saving...
                </>
              ) : isEditing ? (
                "Save changes"
              ) : (
                "Create view"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
