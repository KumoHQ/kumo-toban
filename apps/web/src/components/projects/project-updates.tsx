"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Loader2, Megaphone, Trash2 } from "lucide-react";
import * as React from "react";
import Markdown from "react-markdown";
import { toast } from "sonner";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/textarea";
import { shortTime } from "@/lib/date-utils";
import { getErrorMessage } from "@/lib/utils";

type Update = FunctionReturnType<typeof api.projectUpdates.list>[number];

/** What someone wrote about how the project is going. `children` is what can be done with it, on the right. */
export function UpdateCard({ update, children }: { update: Update; children?: React.ReactNode }) {
  const { author, _creationTime, body } = update;
  return (
    <article className="rounded-[10px] border bg-card p-4">
      <header className="flex items-center gap-2 text-[13px]">
        <PersonAvatar person={author} solid className="size-6" />
        <span className="truncate font-semibold">{author?.name ?? "Someone who left"}</span>
        <time
          dateTime={new Date(_creationTime).toISOString()}
          title={new Date(_creationTime).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
          className="shrink-0 text-xs text-muted-foreground"
        >
          {shortTime(_creationTime)}
        </time>
        <div className="-my-1 ml-auto flex shrink-0 items-center">{children}</div>
      </header>
      {/* A single line break is kept: people write these as they write a message. */}
      <div className="prose prose-sm dark:prose-invert mt-2 max-w-none text-sm leading-[22px] break-words [&_p]:whitespace-pre-line [&>:first-child]:mt-0 [&>:last-child]:mb-0">
        <Markdown>{body}</Markdown>
      </div>
    </article>
  );
}

/** Every update, newest first. `me` can delete their own, and an admin can delete any. */
export function ProjectUpdates({ updates, me, isAdmin }: { updates: Update[] | undefined; me?: string; isAdmin: boolean }) {
  const remove = useMutation(api.projectUpdates.remove);
  const [deleting, setDeleting] = React.useState<Update | null>(null);

  if (!updates) return null;
  if (updates.length === 0) {
    return (
      <EmptyState
        icon={Megaphone}
        title="No updates yet"
        description="Write one when something changes, so nobody has to ask how the project is going."
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {updates.map((update) => (
        <UpdateCard key={update._id} update={update}>
          {(isAdmin || update.authorId === me) && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label="Delete update"
              title="Delete update"
              onClick={() => setDeleting(update)}
            >
              <Trash2 />
            </Button>
          )}
        </UpdateCard>
      ))}
      <ConfirmDialog
        title="Delete this update?"
        description="It goes for everyone, and can't be brought back."
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove({ updateId: deleting._id });
            setDeleting(null);
          } catch (error) {
            toast.error(getErrorMessage(error, "Failed to delete the update"));
          }
        }}
      />
    </div>
  );
}

export function WriteUpdateDialog({
  projectId,
  open,
  onOpenChange,
}: {
  projectId: Id<"projects">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const create = useMutation(api.projectUpdates.create);
  // Kept while the dialog is closed, so a stray click outside loses nothing.
  const [body, setBody] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  async function post(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      await create({ projectId, body });
      setBody((now) => (now === body ? "" : now)); // what was typed meanwhile stays
      onOpenChange(false);
      toast.success("Update posted");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to post the update"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Write update</DialogTitle>
          <DialogDescription>Shows on the project's overview, for everyone who can see the project.</DialogDescription>
        </DialogHeader>
        <form onSubmit={post} className="grid gap-4">
          <Textarea
            aria-label="Update"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="What moved, what could move the date, and what happens next"
            className="max-h-[50svh] min-h-32"
            autoFocus
          />
          <DialogFooter className="items-center">
            <span className="mr-auto text-xs text-muted-foreground">Markdown works here.</span>
            <Button type="submit" disabled={isSaving || !body.trim()}>
              {isSaving && <Loader2 className="animate-spin" />}
              Post update
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
