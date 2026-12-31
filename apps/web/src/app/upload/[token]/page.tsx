"use client";

import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { MAX_ATTACHMENT_BYTES } from "@kumo-toban/backend/convex/lib/uploads";
import { toast } from "sonner";
import { FileIcon, Loader2, Upload, X } from "lucide-react";

import { FrontDoor, FrontDoorHeading } from "@/components/front-door/front-door";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn, getErrorMessage } from "@/lib/utils";

const MAX_FILES = 8;

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Notice({ title, description }: { title: string; description: string }) {
  return (
    <FrontDoor>
      <FrontDoorHeading title={title}>{description}</FrontDoorHeading>
    </FrontDoor>
  );
}

/**
 * One-time upload page behind an MCP `create_upload_link`: whoever has the link
 * drops files here and they're posted on the issue as a comment by the
 * person whose agent made the link. No sign-in — the token is the credential.
 */
export default function UploadLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const link = useQuery(api.uploadLinks.get, { token });
  const generateUploadUrl = useMutation(api.uploadLinks.generateUploadUrl);
  const submit = useAction(api.uploadLinks.submit);

  const [files, setFiles] = useState<File[]>([]);
  const [comment, setComment] = useState<string | null>(null); // null = the link's pre-filled text
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [postedTo, setPostedTo] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function addFiles(incoming: File[]) {
    const tooBig = incoming.filter((f) => f.size > MAX_ATTACHMENT_BYTES);
    if (tooBig.length) toast.error(`${tooBig.map((f) => f.name).join(", ")}: each file must be under 100 MB`);
    setFiles((current) => {
      const next = [...current, ...incoming.filter((f) => f.size <= MAX_ATTACHMENT_BYTES && f.size > 0)];
      if (next.length > MAX_FILES) toast.error(`At most ${MAX_FILES} files: kept the first ${MAX_FILES}`);
      return next.slice(0, MAX_FILES);
    });
  }

  // Paste a screenshot straight from the clipboard.
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const pasted = Array.from(e.clipboardData?.files ?? []);
      if (pasted.length) {
        e.preventDefault();
        addFiles(pasted);
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  if (postedTo !== null && link) {
    return (
      <FrontDoor>
        <FrontDoorHeading title={`Posted on ${postedTo}`}>You can close this tab.</FrontDoorHeading>
        <Link
          href={`/${link.workspaceSlug}/team/${link.teamId}/issues?issue=${link.issueId}`}
          className={buttonVariants({ variant: "outline", className: "mt-7" })}
        >
          Open the issue
        </Link>
      </FrontDoor>
    );
  }

  if (link === undefined) {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <Loader2 aria-label="Loading" className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (link === null) return <Notice title="This upload link does not exist" description="Check that you have the whole link, or ask for a new one." />;
  // Posting uses the link up a moment before the page hears that it worked.
  if (link.used && progress === null) return <Notice title="This upload link was already used" description="Its files are posted. Ask for a new link to add more." />;
  if (link.expiresAt < Date.now()) return <Notice title="This upload link has run out" description="Upload links work for 30 minutes. Ask for a new one." />;

  const text = comment ?? link.comment;
  const posting = progress !== null;

  async function post() {
    if (!files.length) {
      toast.error("Add at least one file");
      return;
    }
    try {
      const uploaded: Array<{ storageId: string; name: string }> = [];
      for (const [i, file] of files.entries()) {
        setProgress(`Uploading ${i + 1} of ${files.length}…`);
        const uploadUrl = await generateUploadUrl({ token });
        const res = await fetch(uploadUrl, {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!res.ok) throw new Error(`Upload of ${file.name} failed`);
        const { storageId } = (await res.json()) as { storageId: string };
        uploaded.push({ storageId, name: file.name });
      }
      setProgress("Posting…");
      const result = await submit({
        token,
        comment: text,
        files: uploaded.map((f) => ({ storageId: f.storageId as Id<"_storage">, name: f.name })),
      });
      setPostedTo(result.issueIdentifier);
    } catch (e) {
      toast.error(getErrorMessage(e, "Couldn't post the files"));
    } finally {
      setProgress(null);
    }
  }

  return (
    <FrontDoor>
      <FrontDoorHeading title={`Add files to ${link.issueIdentifier}`}>
        {link.issueTitle}, in {link.workspaceName}. The files are posted there as a comment from {link.creatorName}.
      </FrontDoorHeading>
      <div className="mt-7 grid gap-4">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(Array.from(e.dataTransfer.files));
          }}
          disabled={posting}
          className={cn(
            "flex w-full cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center text-[13px] text-muted-foreground transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            dragging ? "border-selected-border bg-selected" : "border-input hover:bg-accent",
          )}
        >
          <Upload className="size-6" />
          <span>
            <span className="font-medium text-foreground">Drop files</span>, click to choose, or paste a screenshot
          </span>
          <span className="text-xs">Any kind of file, up to {MAX_FILES} of them and 100 MB each</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />

        {files.length > 0 && (
          <ul className="space-y-1">
            {files.map((file, i) => (
              <li key={`${file.name}-${i}`} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                <FileIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatSize(file.size)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  disabled={posting}
                  onClick={() => setFiles((current) => current.filter((_, j) => j !== i))}
                  className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-2">
          <Label htmlFor="comment">Comment (optional)</Label>
          <Textarea id="comment" value={text} onChange={(e) => setComment(e.target.value)} rows={3} disabled={posting} />
        </div>

        <Button className="justify-self-start" onClick={post} disabled={posting || files.length === 0}>
          {posting ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              {progress}
            </>
          ) : (
            `Post ${files.length || ""} ${files.length === 1 ? "file" : "files"} on ${link.issueIdentifier}`.replace("  ", " ")
          )}
        </Button>
      </div>
    </FrontDoor>
  );
}
