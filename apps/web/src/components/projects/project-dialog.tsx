"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

/** The project's colour in the pickers on an issue, and on the phone. */
const COLOURS = {
  Indigo: "#6366f1",
  Violet: "#8b5cf6",
  Purple: "#a855f7",
  Fuchsia: "#d946ef",
  Pink: "#ec4899",
  Rose: "#f43f5e",
  Red: "#ef4444",
  Orange: "#f97316",
  Yellow: "#eab308",
  Green: "#22c55e",
  Teal: "#14b8a6",
  Cyan: "#06b6d4",
};

type Project = { _id: Id<"projects">; name: string; description?: string; color?: string };

/** Creates a project and opens it, or edits the `project` given. */
export function ProjectDialog({ project, open, onOpenChange }: { project?: Project; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{project ? "Edit project" : "New project"}</DialogTitle>
          {!project && <DialogDescription>A project groups issues from any team and tracks them together.</DialogDescription>}
        </DialogHeader>
        {/* Mounted with the dialog, so it opens with what the project is called now. */}
        <ProjectForm project={project} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ProjectForm({ project, onDone }: { project?: Project; onDone: () => void }) {
  const { workspaceId, slug } = useWorkspace();
  const router = useRouter();
  const create = useMutation(api.projects.create);
  const update = useMutation(api.projects.update);
  const [name, setName] = React.useState(project?.name ?? "");
  const [description, setDescription] = React.useState(project?.description ?? "");
  const [color, setColor] = React.useState(project?.color ?? COLOURS.Indigo);
  const [isSaving, setIsSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      const fields = { name: name.trim(), description: description.trim(), color };
      if (project) {
        await update({ projectId: project._id, ...fields });
      } else {
        const projectId = await create({ workspaceId, ...fields });
        router.push(`/${slug}/projects/${projectId}` as any);
      }
      onDone();
    } catch (error) {
      toast.error(getErrorMessage(error, project ? "Failed to save the project" : "Failed to create the project"));
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="project-name">Name</Label>
        <Input id="project-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="project-description">Description</Label>
        <Textarea
          id="project-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What will be true when it is done?"
        />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Colour</legend>
        <div className="flex flex-wrap gap-2">
          {Object.entries(COLOURS).map(([label, value]) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={color === value}
              onClick={() => setColor(value)}
              className="flex size-7 cursor-pointer items-center justify-center rounded-full text-white focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover focus-visible:outline-none"
              style={{ backgroundColor: value }}
            >
              {color === value && <Check className="size-4" strokeWidth={3} />}
            </button>
          ))}
        </div>
      </fieldset>
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim()}>
          {isSaving && <Loader2 className="animate-spin" />}
          {project ? "Save" : "Create project"}
        </Button>
      </DialogFooter>
    </form>
  );
}
