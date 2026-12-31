"use client";

import * as React from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { toast } from "sonner";
import { X, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { cn, getErrorMessage } from "@/lib/utils";
import { AddButton, SectionHeading } from "@/components/issues/section-heading";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";

type ChecklistItem = {
  id: string;
  text: string;
  completed: boolean;
};

type Checklist = {
  _id: string;
  name: string;
  items: ChecklistItem[];
};

export function IssueChecklists({ issueId }: { issueId: string }) {
  const checklists = useQuery(api.checklists.listByIssue, {
    issueId: issueId as Id<"issues">,
  });

  const createChecklist = useMutation(api.checklists.create);
  const updateChecklist = useMutation(api.checklists.update);
  const duplicateChecklist = useMutation(api.checklists.duplicate);
  const removeChecklist = useMutation(api.checklists.remove);

  const [showNewForm, setShowNewForm] = React.useState(false);
  const [newName, setNewName] = React.useState("");

  function closeNewForm() {
    setShowNewForm(false);
    setNewName("");
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await createChecklist({
        issueId: issueId as Id<"issues">,
        name: newName.trim(),
      });
      closeNewForm();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to create checklist"));
    }
  }

  if (!checklists) return null;

  return (
    <>
      {checklists.map((checklist: Checklist) => (
        <ChecklistSection
          key={checklist._id}
          checklist={checklist}
          onUpdate={async (items) => {
            try {
              await updateChecklist({
                checklistId: checklist._id as Id<"checklists">,
                items,
              });
            } catch (error) {
              toast.error(getErrorMessage(error, "Failed to update"));
            }
          }}
          onRename={async (name) => {
            try {
              await updateChecklist({
                checklistId: checklist._id as Id<"checklists">,
                name,
              });
            } catch (error) {
              toast.error(getErrorMessage(error, "Failed to rename"));
            }
          }}
          onDuplicate={async () => {
            try {
              await duplicateChecklist({
                checklistId: checklist._id as Id<"checklists">,
                name: `${checklist.name} (Copy)`,
              });
              toast.success("Checklist duplicated");
            } catch (error) {
              toast.error(getErrorMessage(error, "Failed to duplicate"));
            }
          }}
          onRemove={async () => {
            try {
              await removeChecklist({
                checklistId: checklist._id as Id<"checklists">,
              });
            } catch (error) {
              toast.error(getErrorMessage(error, "Failed to remove"));
            }
          }}
        />
      ))}

      {showNewForm ? (
        <section>
          <form onSubmit={handleCreate} className="flex items-center gap-2">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") closeNewForm();
              }}
              placeholder="Checklist name"
              aria-label="Checklist name"
              className="h-8"
              autoFocus
            />
            <Button type="submit" variant="outline" disabled={!newName.trim()}>
              Add
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Cancel" onClick={closeNewForm}>
              <X />
            </Button>
          </form>
        </section>
      ) : (
        <AddButton onClick={() => setShowNewForm(true)}>Checklist</AddButton>
      )}
    </>
  );
}

// Shown when the checklist is hovered or the button has focus; always on touch.
const QUIET =
  "opacity-0 group-hover/checklist:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100";

function ChecklistSection({
  checklist,
  onUpdate,
  onRename,
  onDuplicate,
  onRemove,
}: {
  checklist: Checklist;
  onUpdate: (items: ChecklistItem[]) => void;
  onRename: (name: string) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const [newItemText, setNewItemText] = React.useState("");
  const [editingName, setEditingName] = React.useState(false);
  const [nameValue, setNameValue] = React.useState(checklist.name);

  const completed = checklist.items.filter((i) => i.completed).length;

  function handleToggle(itemId: string) {
    const updated = checklist.items.map((item) =>
      item.id === itemId ? { ...item, completed: !item.completed } : item
    );
    onUpdate(updated);
  }

  function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newItemText.trim()) return;
    const newItem: ChecklistItem = {
      id: crypto.randomUUID(),
      text: newItemText.trim(),
      completed: false,
    };
    onUpdate([...checklist.items, newItem]);
    setNewItemText("");
  }

  function handleRemoveItem(itemId: string) {
    onUpdate(checklist.items.filter((item) => item.id !== itemId));
  }

  function handleNameSave() {
    if (nameValue.trim() && nameValue !== checklist.name) {
      onRename(nameValue.trim());
    } else {
      setNameValue(checklist.name);
    }
    setEditingName(false);
  }

  return (
    <section className="group/checklist">
      <SectionHeading
        title={
          editingName ? (
            <input
              type="text"
              value={nameValue}
              onChange={(e) => setNameValue(e.target.value)}
              onBlur={handleNameSave}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleNameSave();
                if (e.key === "Escape") {
                  setNameValue(checklist.name);
                  setEditingName(false);
                }
              }}
              aria-label="Checklist name"
              className="border-b border-ring bg-transparent focus:outline-none"
              autoFocus
            />
          ) : (
            <button type="button" title="Rename" onClick={() => setEditingName(true)} className="cursor-text">
              {checklist.name}
            </button>
          )
        }
        count={checklist.items.length > 0 ? `${completed} of ${checklist.items.length}` : undefined}
      >
        <Button variant="ghost" size="icon-sm" onClick={onDuplicate} aria-label="Duplicate checklist" title="Duplicate checklist" className={QUIET}>
          <Copy className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label="Remove checklist" title="Remove checklist" className={QUIET}>
          <X className="size-3.5" />
        </Button>
      </SectionHeading>

      {checklist.items.map((item) => (
        <div key={item.id} className="group/item flex items-start gap-2.5 py-1">
          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
            <Checkbox checked={item.completed} onCheckedChange={() => handleToggle(item.id)} className="mt-0.5" />
            <span className={cn("min-w-0 break-words", item.completed && "text-muted-foreground")}>{item.text}</span>
          </label>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => handleRemoveItem(item.id)}
            aria-label={`Remove ${item.text}`}
            title="Remove"
            className="opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <X />
          </Button>
        </div>
      ))}

      <form onSubmit={handleAddItem}>
        <input
          value={newItemText}
          onChange={(e) => setNewItemText(e.target.value)}
          placeholder="Add an item"
          aria-label={`Add an item to ${checklist.name}`}
          className="h-7 w-full rounded-sm bg-transparent pl-[26px] outline-none placeholder:text-foreground-subtlest focus-visible:bg-accent"
        />
      </form>
    </section>
  );
}
