"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useAction, useMutation } from "convex/react";
import { ChevronDown, FileText, Folder, Loader2, Presentation, Sheet, Upload } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";
import { NameDialog } from "@/components/documents/name-dialog";

const KINDS = [
  { type: "document", label: "Document", icon: FileText },
  { type: "spreadsheet", label: "Spreadsheet", icon: Sheet },
  { type: "presentation", label: "Presentation", icon: Presentation },
] as const;

/** Upload, and New for a Google file or a folder. Folders don't go inside folders, so there is no New folder in one. */
export function AddDocuments({ folderId }: { folderId?: Id<"documentFolders"> }) {
  const { workspaceId } = useWorkspace();
  const createDocument = useAction(api.documentActions.createDocument);
  const createFolder = useAction(api.documentActions.createFolder);
  const [adding, setAdding] = React.useState<(typeof KINDS)[number] | "folder" | null>(null);

  async function create(name: string) {
    try {
      if (adding === "folder") {
        await createFolder({ workspaceId, name });
      } else if (adding) {
        const { driveUrl } = await createDocument({ workspaceId, folderId, name, type: adding.type });
        // A browser may block a tab that opens this long after the click.
        if (!window.open(driveUrl, "_blank")) {
          toast.success(`Created ${name}`, { action: { label: "Open", onClick: () => window.open(driveUrl, "_blank") } });
        }
      }
      setAdding(null);
    } catch (error) {
      toast.error(getErrorMessage(error, `Failed to create ${name}`));
    }
  }

  return (
    <>
      <UploadButton folderId={folderId} />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
          New
          <ChevronDown className="text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {KINDS.map((kind) => (
            <DropdownMenuItem key={kind.type} onClick={() => setAdding(kind)}>
              <kind.icon />
              {kind.label}
            </DropdownMenuItem>
          ))}
          {!folderId && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setAdding("folder")}>
                <Folder />
                Folder
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {adding && (
        <NameDialog
          title={`New ${adding === "folder" ? "folder" : adding.label.toLowerCase()}`}
          action="Create"
          onOpenChange={(open) => !open && setAdding(null)}
          onSubmit={create}
        />
      )}
    </>
  );
}

function UploadButton({ folderId }: { folderId?: Id<"documentFolders"> }) {
  const { workspaceId } = useWorkspace();
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const uploadDocument = useAction(api.documentActions.uploadDocument);
  const input = React.useRef<HTMLInputElement>(null);
  const [progress, setProgress] = React.useState<{ at: number; of: number } | null>(null);

  async function upload(files: File[]) {
    let uploaded = 0;
    for (const [i, file] of files.entries()) {
      setProgress({ at: i + 1, of: files.length });
      const mimeType = file.type || "application/octet-stream";
      try {
        const response = await fetch(await generateUploadUrl({ workspaceId }), { method: "POST", headers: { "Content-Type": mimeType }, body: file });
        if (!response.ok) throw new Error(`Failed to upload ${file.name}`);
        const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
        await uploadDocument({ workspaceId, folderId, name: file.name, mimeType, storageId });
        uploaded += 1;
      } catch (error) {
        toast.error(getErrorMessage(error, `Failed to upload ${file.name}`));
      }
    }
    setProgress(null);
    if (uploaded) toast.success(files.length === 1 ? `Uploaded ${files[0]!.name}` : `Uploaded ${uploaded} files`);
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          void upload([...(e.target.files ?? [])]);
          e.target.value = ""; // so the same file can be picked again
        }}
      />
      <Button variant="outline" size="sm" disabled={!!progress} onClick={() => input.current?.click()}>
        {progress ? <Loader2 className="animate-spin" /> : <Upload />}
        {progress ? (progress.of > 1 ? `Uploading ${progress.at} of ${progress.of}` : "Uploading") : "Upload"}
      </Button>
    </>
  );
}
