"use client";

import { AddDocuments } from "@/components/documents/add-documents";
import { DocumentList, useCanEditDocuments } from "@/components/documents/document-list";
import { PageHeader } from "@/components/page-header";

export default function DocumentsPage() {
  const canEdit = useCanEditDocuments();
  return (
    <div className="flex min-h-svh min-w-0 flex-1 flex-col">
      <PageHeader title="Documents" actions={canEdit && <AddDocuments />} />
      <DocumentList />
    </div>
  );
}
