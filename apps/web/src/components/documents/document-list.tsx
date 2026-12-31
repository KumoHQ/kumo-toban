"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useAction, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { FileText, Folder, Link2, MoreHorizontal, Pencil, Trash2, Unplug } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { GroupHeading } from "@/components/ui/group-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { shortDate } from "@/lib/date-utils";
import { cn, getErrorMessage } from "@/lib/utils";
import { docIconHueClass, FOLDER_ICON_HUE_CLASS, getDocIcon } from "@/components/documents/document-ads";
import { NameDialog } from "@/components/documents/name-dialog";

type DocumentRow = FunctionReturnType<typeof api.documents.list>[number];
type FolderRow = FunctionReturnType<typeof api.documentFolders.list>[number];
/** What a dialog is about. `documentCount` is there for a folder only. */
type Item = { id: Id<"documents"> | Id<"documentFolders">; name: string; documentCount?: number };

const LINK =
  "flex h-11 min-w-0 flex-1 items-center gap-2.5 pl-11 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";

const filesText = (n: number) => (n === 0 ? "Empty" : `${n} ${n === 1 ? "file" : "files"}`);

/** Whether someone can add and change documents here: not a viewer, and there is a Google Drive to keep them in. */
export function useCanEditDocuments(): boolean {
  const { role } = useWorkspace();
  const isConnected = useQuery(api.documents.isDriveConnected);
  return role !== "viewer" && isConnected === true;
}

/** The files of one folder, or without a `folderId` the workspace's folders and the files outside them. */
export function DocumentList({ folderId }: { folderId?: Id<"documentFolders"> }) {
  const { workspaceId, slug } = useWorkspace();
  const canEdit = useCanEditDocuments();
  const isConnected = useQuery(api.documents.isDriveConnected);
  const allFolders = useQuery(api.documentFolders.list, { workspaceId });
  const documents = useQuery(api.documents.list, { workspaceId, folderId });
  const [folded, setFolded] = React.useState<string[]>([]);
  const [renaming, setRenaming] = React.useState<Item | null>(null);
  const [deleting, setDeleting] = React.useState<Item | null>(null);
  const actions = useItemActions();

  if (!allFolders || !documents || isConnected === undefined) {
    return (
      <div aria-busy="true" aria-label="Loading documents" className="flex flex-col gap-2 p-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  }

  const folders = folderId ? [] : allFolders.toSorted((a, b) => a.name.localeCompare(b.name));
  const newestFirst = documents.toSorted((a, b) => b._creationTime - a._creationTime);

  if (folders.length + documents.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center py-16">
        {isConnected ? (
          <EmptyState
            icon={FileText}
            title={folderId ? "This folder is empty" : "No documents yet"}
            description="Specs, notes and sheets the whole workspace can open. AI chat can answer questions from them."
          />
        ) : (
          <EmptyState
            icon={Unplug}
            title="Google Drive is not connected"
            description="Documents are kept in Google Drive. Whoever runs this copy of Kumo can connect it with GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY."
          />
        )}
      </div>
    );
  }

  const menuFor = (item: Item, driveUrl?: string) => (
    <ItemMenu name={item.name} driveUrl={driveUrl} onRename={canEdit ? () => setRenaming(item) : undefined} onDelete={canEdit ? () => setDeleting(item) : undefined} />
  );
  const group = (label: string, count: number, rows: React.ReactNode) =>
    count > 0 && (
      <section aria-label={label}>
        {!folderId && (
          <GroupHeading
            label={label}
            count={count}
            isOpen={!folded.includes(label)}
            onToggle={() => setFolded(folded.includes(label) ? folded.filter((l) => l !== label) : [...folded, label])}
          />
        )}
        {!folded.includes(label) && <ul className="divide-y border-b">{rows}</ul>}
      </section>
    );

  return (
    <div className="@container text-[13px]">
      {group(
        "Folders",
        folders.length,
        folders.map((folder) => (
          <Row key={folder._id} item={folder} menu={canEdit && menuFor({ id: folder._id, name: folder.name, documentCount: folder.documentCount })}>
            <Link href={`/${slug}/documents/${folder._id}` as any} className={LINK}>
              <Folder aria-hidden className={cn("size-4 shrink-0", FOLDER_ICON_HUE_CLASS)} />
              <span className="min-w-0 flex-1 truncate font-medium">{folder.name}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">{filesText(folder.documentCount)}</span>
            </Link>
          </Row>
        )),
      )}
      {group(
        "Files",
        newestFirst.length,
        newestFirst.map((document) => {
          const Icon = getDocIcon(document.mimeType);
          return (
            <Row key={document._id} item={document} menu={menuFor({ id: document._id, name: document.name }, document.driveUrl)}>
              <a href={document.driveUrl} target="_blank" rel="noreferrer" title="Open in Google Drive" className={cn(LINK, folderId && "pl-5")}>
                <Icon aria-hidden className={cn("size-4 shrink-0", docIconHueClass(document.mimeType))} />
                <span className="min-w-0 flex-1 truncate font-medium">{document.name}</span>
              </a>
            </Row>
          );
        }),
      )}
      {documents.length > 0 && <p className="px-5 py-3 text-xs text-muted-foreground">Files are kept in Google Drive. Anyone who has a file’s link can edit it.</p>}

      {renaming && (
        <NameDialog
          title={renaming.documentCount === undefined ? "Rename file" : "Rename folder"}
          name={renaming.name}
          action="Rename"
          onOpenChange={(open) => !open && setRenaming(null)}
          onSubmit={async (name) => (await actions.rename(renaming, name)) && setRenaming(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          description={`${goesWith(deleting)} This can't be undone.`}
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          onConfirm={async () => (await actions.remove(deleting)) && setDeleting(null)}
        />
      )}
    </div>
  );
}

function goesWith({ documentCount }: Item): string {
  if (documentCount === undefined) return "It is deleted from Google Drive too, for everyone.";
  if (documentCount === 0) return "It is deleted from Google Drive too. It has no files in it.";
  return `The ${documentCount === 1 ? "file" : `${documentCount} files`} in it ${documentCount === 1 ? "is" : "are"} deleted from Google Drive too, for everyone.`;
}

/** Each says whether it worked, and shows the error when it didn't. */
function useItemActions() {
  const renameDocument = useAction(api.documentActions.renameDocument);
  const renameFolder = useAction(api.documentActions.renameFolder);
  const deleteDocument = useAction(api.documentActions.deleteDocument);
  const deleteFolder = useAction(api.documentActions.deleteFolder);

  async function run(action: Promise<unknown>, failure: string): Promise<boolean> {
    try {
      await action;
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, failure));
      return false;
    }
  }
  return {
    rename: ({ id, name: old, documentCount }: Item, name: string) =>
      run(
        documentCount === undefined
          ? renameDocument({ documentId: id as Id<"documents">, name })
          : renameFolder({ folderId: id as Id<"documentFolders">, name }),
        `Failed to rename ${old}`,
      ),
    remove: ({ id, name, documentCount }: Item) =>
      run(
        documentCount === undefined ? deleteDocument({ documentId: id as Id<"documents"> }) : deleteFolder({ folderId: id as Id<"documentFolders"> }),
        `Failed to delete ${name}`,
      ),
  };
}

/** The link, then who added it and when, then what can be done with it. Detail goes as the list narrows. */
function Row({ item: { creator, _creationTime }, menu, children }: { item: DocumentRow | FolderRow; menu: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-4 pr-3 hover:bg-accent">
      {children}
      <span className="flex w-40 shrink-0 items-center gap-2 text-muted-foreground @max-2xl:hidden">
        <PersonAvatar person={creator} />
        <span className="truncate">{creator?.name ?? "Someone who left"}</span>
      </span>
      <span className="w-20 shrink-0 text-right text-muted-foreground tabular-nums @max-md:hidden">{shortDate(_creationTime)}</span>
      {menu || <span className="w-7 shrink-0 @max-md:hidden" />}
    </li>
  );
}

function ItemMenu({ name, driveUrl, onRename, onDelete }: { name: string; driveUrl?: string; onRename?: () => void; onDelete?: () => void }) {
  async function copyLink(url: string) {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied. Anyone who has it can edit the file.");
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`} title="Actions" />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {driveUrl && (
          <DropdownMenuItem onClick={() => copyLink(driveUrl)}>
            <Link2 />
            Copy link
          </DropdownMenuItem>
        )}
        {onRename && (
          <DropdownMenuItem onClick={onRename}>
            <Pencil />
            Rename…
          </DropdownMenuItem>
        )}
        {onDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 />
              Delete…
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
