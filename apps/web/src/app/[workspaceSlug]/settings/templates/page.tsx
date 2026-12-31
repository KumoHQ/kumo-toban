"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Doc } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { FileText, Loader2, Plus } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { IssueTypeIcon, issueTypeConfig, type IssueType } from "@/components/issues/issue-type-icon";
import { PriorityIcon, priorityConfig, type Priority } from "@/components/issues/priority-icon";
import { RowActions } from "@/components/settings/row-actions";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

type Template = Doc<"issueTemplates">;

const TYPES = ["story", "bug", "enhancement", "task"] as const satisfies IssueType[];
const PRIORITIES = ["urgent", "high", "medium", "low"] as const satisfies Priority[];

export default function TemplatesSettingsPage() {
  const { workspaceId, role } = useWorkspace();
  const templates = useQuery(api.issueTemplates.list, { workspaceId });
  const remove = useMutation(api.issueTemplates.remove);
  const [editing, setEditing] = React.useState<Template | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<Template | null>(null);
  const canEdit = role !== "viewer";

  async function handleDelete() {
    if (!deleting) return;
    try {
      await remove({ templateId: deleting._id });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete the template"));
    }
    setDeleting(null);
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="Issue templates" description="A start for issues people write again and again. Choose one in the New issue box to fill it in.">
        {canEdit && (
          <Button onClick={() => setEditing("new")}>
            <Plus />
            New template
          </Button>
        )}
      </SettingsHeading>

      {!templates ? (
        <Skeleton className="h-36 w-full" />
      ) : templates.length === 0 ? (
        <EmptyState icon={FileText} title="No templates yet" description="Add one for a bug report, say, with the questions you always ask." />
      ) : (
        <ul className="divide-y border-y">
          {templates.map((template) => (
            <li key={template._id} className="flex h-12 items-center gap-3 text-[13px]">
              <span className="max-w-1/2 shrink-0 truncate font-medium">{template.name}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {/* Templates made through the API can hold a literal "\n". */}
                {template.description?.replace(/\\n|\n/g, " ")}
              </span>
              {template.type && (
                <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground @max-lg:hidden">
                  <IssueTypeIcon type={template.type} className="size-3.5" />
                  {issueTypeConfig[template.type].label}
                </span>
              )}
              {template.priority && template.priority !== "none" && (
                <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground @max-lg:hidden">
                  <PriorityIcon priority={template.priority} className="size-3.5" />
                  {priorityConfig[template.priority].label}
                </span>
              )}
              {canEdit && <RowActions name={template.name} onEdit={() => setEditing(template)} onDelete={() => setDeleting(template)} />}
            </li>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "New template" : "Edit template"}</DialogTitle>
          </DialogHeader>
          {editing && <TemplateForm template={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        title={`Delete ${deleting?.name}?`}
        description="Issues already made from it stay as they are. It cannot be undone."
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

function TemplateForm({ template, onClose }: { template?: Template; onClose: () => void }) {
  const { workspaceId } = useWorkspace();
  const create = useMutation(api.issueTemplates.create);
  const update = useMutation(api.issueTemplates.update);
  /** The form edits the first checklist. Only the API makes more, and those are kept. */
  const [checklist, ...otherChecklists] = template?.checklistItems ?? [];
  const [name, setName] = React.useState(template?.name ?? "");
  const [description, setDescription] = React.useState(template?.description ?? "");
  const [type, setType] = React.useState(template?.type ?? null);
  const [priority, setPriority] = React.useState(template?.priority === "none" ? null : (template?.priority ?? null));
  const [checklistName, setChecklistName] = React.useState(checklist?.name ?? "");
  const [checklistItems, setChecklistItems] = React.useState(checklist?.items.join("\n") ?? "");
  const [isSaving, setIsSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    const items = checklistItems.split("\n").flatMap((line) => line.trim() || []);
    const fields = {
      name: name.trim(),
      description: description.trim(),
      checklistItems: items.length > 0 ? [{ name: checklistName.trim() || "Checklist", items }, ...otherChecklists] : otherChecklists,
    };
    try {
      if (template) await update({ templateId: template._id, ...fields, type, priority });
      else await create({ workspaceId, ...fields, type: type ?? undefined, priority: priority ?? undefined });
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save the template"));
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="template-name">Name</Label>
        <Input id="template-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Bug report" required autoFocus autoComplete="off" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="template-description">Description of the issue</Label>
        <Textarea id="template-description" value={description} onChange={(e) => setDescription(e.target.value)} className="max-h-40" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Choice
          label="Type"
          none="No type"
          value={type}
          onChange={setType}
          options={TYPES.map((t) => ({ value: t, label: issueTypeConfig[t].label, icon: <IssueTypeIcon type={t} className="size-3.5" /> }))}
        />
        <Choice
          label="Priority"
          none="No priority"
          value={priority}
          onChange={setPriority}
          options={PRIORITIES.map((p) => ({ value: p, label: priorityConfig[p].label, icon: <PriorityIcon priority={p} className="size-3.5" /> }))}
        />
      </div>
      <fieldset className="grid min-w-0 gap-2">
        <legend className="mb-2 text-sm leading-none font-medium">Checklist</legend>
        <Input
          aria-label="Name of the checklist"
          value={checklistName}
          onChange={(e) => setChecklistName(e.target.value)}
          placeholder="Name, such as Acceptance criteria"
          autoComplete="off"
        />
        <Textarea
          aria-label="Items of the checklist, one on each line"
          value={checklistItems}
          onChange={(e) => setChecklistItems(e.target.value)}
          placeholder="One item on each line"
          className="max-h-40"
        />
        {otherChecklists.length > 0 && (
          <p className="text-xs text-muted-foreground">Kept as they are: {otherChecklists.map((c) => c.name).join(", ")}.</p>
        )}
      </fieldset>
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim()}>
          {isSaving && <Loader2 className="animate-spin" />}
          {template ? "Save" : "Add template"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** One of a few options, or none (null). */
function Choice<T extends string>({
  label,
  none,
  value,
  onChange,
  options,
}: {
  label: string;
  none: string;
  value: T | null;
  onChange: (value: T | null) => void;
  options: { value: T; label: string; icon: React.ReactNode }[];
}) {
  const chosen = options.find((o) => o.value === value);
  return (
    <div className="grid content-start gap-2">
      <span className="text-sm leading-none font-medium">{label}</span>
      <Select value={value ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : (v as T))}>
        <SelectTrigger className="w-full text-[13px]" aria-label={label}>
          <span className="flex items-center gap-2 truncate">
            {chosen?.icon}
            {chosen?.label ?? <span className="text-muted-foreground">{none}</span>}
          </span>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} className="p-1">
          <SelectItem value="none">{none}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.icon}
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
