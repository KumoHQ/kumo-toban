"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { Folder } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DetailHeader } from "@/components/detail-page";
import { AddDocuments } from "@/components/documents/add-documents";
import { DocumentList, useCanEditDocuments } from "@/components/documents/document-list";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { useWorkspace } from "@/components/workspace-provider";

export default function DocumentFolderPage() {
  const { workspaceId, slug } = useWorkspace();
  const { folderId } = useParams<{ folderId: string }>();
  const canEdit = useCanEditDocuments();
  const folders = useQuery(api.documentFolders.list, { workspaceId });
  const folder = folders?.find((f) => f._id === folderId);
  const back = `/${slug}/documents`;

  if (folders && !folder) {
    return (
      <div className="flex min-h-svh flex-1 items-center justify-center">
        <EmptyState
          icon={Folder}
          title="This folder is not here"
          description="It was deleted, or it belongs to another workspace."
          action={
            <Link href={back as any} className={buttonVariants({ variant: "outline", size: "sm" })}>
              All documents
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-svh min-w-0 flex-1 flex-col">
      <DetailHeader parent={{ label: "Documents", href: back, onPhone: true }} name={folder?.name ?? ""}>
        {folder && canEdit && (
          <div className="flex gap-1.5">
            <AddDocuments folderId={folder._id} />
          </div>
        )}
      </DetailHeader>
      {folder && <DocumentList folderId={folder._id} />}
    </div>
  );
}
