"use client";

import * as React from "react";
import { use } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { WorkspaceProvider } from "@/components/workspace-provider";
import { AppSidebar } from "@/components/app-sidebar";
import { IssueDetailPanel } from "@/components/issues/issue-detail-panel";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { CommandPalette } from "@/components/command-palette";
import {
  CreateIssueProvider,
  useCreateIssue,
} from "@/components/create-issue-context";
import { KeyboardShortcutsDialog } from "@/components/keyboard-shortcuts-dialog";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";

function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const { openCreateIssue } = useCreateIssue();
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);

  useKeyboardShortcuts({
    onToggleShortcutsDialog: () => setShortcutsOpen((prev) => !prev),
  });

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>{children}</SidebarInset>
      <IssueDetailPanel />
      <CreateIssueDialog />
      <CommandPalette onCreateIssue={() => openCreateIssue()} />
      <KeyboardShortcutsDialog
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
      />
    </SidebarProvider>
  );
}

export default function WorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspaceSlug: string }>;
}) {
  const { workspaceSlug } = use(params);

  return (
    <WorkspaceProvider slug={workspaceSlug}>
      <CreateIssueProvider>
        <WorkspaceShell>{children}</WorkspaceShell>
      </CreateIssueProvider>
    </WorkspaceProvider>
  );
}
