"use client";

import * as React from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { toast } from "sonner";
import {
  X,
  Image as ImageIcon,
  FileText,
  Link2,
  Loader2,
} from "lucide-react";
import { getErrorMessage } from "@/lib/utils";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { AddButton, SectionHeading } from "@/components/issues/section-heading";
import { useAttachFile } from "@/components/issues/use-attach-file";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";

type Attachment = {
  _id: string;
  type: "file" | "image" | "video" | "link";
  name: string;
  url?: string | null;
  mimeType?: string;
  size?: number;
};

function formatFileSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentIcon({ type }: { type: string }) {
  switch (type) {
    case "image":
      return <ImageIcon className="size-4 shrink-0 text-muted-foreground" />;
    case "link":
      return <Link2 className="size-4 shrink-0 text-muted-foreground" />;
    default:
      return <FileText className="size-4 shrink-0 text-muted-foreground" />;
  }
}

export function IssueAttachments({ issueId }: { issueId: string }) {
  const attachments = useQuery(api.attachments.listByIssue, {
    issueId: issueId as Id<"issues">,
  });

  const attachFile = useAttachFile();
  const addLink = useMutation(api.attachments.addLink);
  const removeAttachment = useMutation(api.attachments.remove);

  const [linkDialogOpen, setLinkDialogOpen] = React.useState(false);
  const [linkName, setLinkName] = React.useState("");
  const [linkUrl, setLinkUrl] = React.useState("");
  const [isUploading, setIsUploading] = React.useState(false);
  const [isAddingLink, setIsAddingLink] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    try {
      for (const file of Array.from(files)) {
        await attachFile(issueId as Id<"issues">, file);
      }
      toast.success("File uploaded");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to upload file"));
    } finally {
      setIsUploading(false);
      // Reset file input
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleAddLink(e: React.FormEvent) {
    e.preventDefault();
    if (!linkName.trim() || !linkUrl.trim()) return;

    setIsAddingLink(true);
    try {
      await addLink({
        issueId: issueId as Id<"issues">,
        name: linkName.trim(),
        url: linkUrl.trim(),
      });
      setLinkName("");
      setLinkUrl("");
      setLinkDialogOpen(false);
      toast.success("Link added");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to add link"));
    } finally {
      setIsAddingLink(false);
    }
  }

  async function handleRemove(attachmentId: string, name: string) {
    // Removing an attachment deletes the stored file, which breaks any copy of
    // it embedded in the description or a comment. We do not scan the bodies
    // for references, so this warns rather than checks.
    const confirmed = window.confirm(
      `Remove "${name}"?\n\nThe file is deleted permanently. If it is embedded in the description or a comment, that copy will stop working.`,
    );
    if (!confirmed) return;

    try {
      await removeAttachment({
        attachmentId: attachmentId as Id<"attachments">,
      });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to remove attachment"));
    }
  }

  if (!attachments) return null;

  return (
    <>
      {attachments.length > 0 && (
        <section>
          <SectionHeading title="Attachments" count={attachments.length} />
          <div className="flex flex-col divide-y border-b">
            {attachments.map((attachment: Attachment) => (
              <div key={attachment._id} className="group flex min-h-9 items-center gap-2.5 text-[13px]">
                <AttachmentIcon type={attachment.type} />
                {attachment.url ? (
                  <a
                    href={attachment.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 flex-1 truncate underline-offset-4 hover:underline"
                  >
                    {attachment.name}
                  </a>
                ) : (
                  <span className="min-w-0 flex-1 truncate">{attachment.name}</span>
                )}
                {attachment.size && (
                  <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(attachment.size)}</span>
                )}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => handleRemove(attachment._id, attachment.name)}
                  aria-label={`Remove ${attachment.name}`}
                  title="Remove"
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <X />
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <AddButton onClick={() => fileInputRef.current?.click()} disabled={isUploading}>
        {isUploading ? "Uploading..." : "File"}
      </AddButton>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFileUpload}
      />

      <Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
        <DialogTrigger render={<AddButton>Link</AddButton>} />
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add link</DialogTitle>
            <DialogDescription>
              Attach a link to this issue.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddLink} className="grid gap-3">
            <div className="grid gap-2">
              <Label>Name</Label>
              <Input
                value={linkName}
                onChange={(e) => setLinkName(e.target.value)}
                placeholder="Link name"
                required
                autoFocus
              />
            </div>
            <div className="grid gap-2">
              <Label>URL</Label>
              <Input
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                type="url"
                required
              />
            </div>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>
                Cancel
              </DialogClose>
              <Button
                type="submit"
                disabled={isAddingLink || !linkName.trim() || !linkUrl.trim()}
              >
                {isAddingLink ? <Loader2 className="animate-spin" /> : null}
                Add link
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
