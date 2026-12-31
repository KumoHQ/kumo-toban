"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { CreateIssueProvider } from "@/components/create-issue-context";
import { useWorkspace, WorkspaceProvider } from "@/components/workspace-provider";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";

/**
 * Gives an issue's own workspace to what is inside. The dashboard opens issues
 * of every workspace, and each has its own members, labels, teams and role.
 */
export function IssueWorkspace({
  workspaceId,
  fallback,
  children,
}: {
  workspaceId: Id<"workspaces">;
  /** Shown until the other workspace has loaded. */
  fallback: ReactNode;
  children: ReactNode;
}) {
  const isElsewhere = workspaceId !== useWorkspace().workspaceId;
  const slug = useQuery(api.workspaces.list, isElsewhere ? {} : "skip")?.find((w) => w._id === workspaceId)?.slug;
  if (!isElsewhere) return children;
  if (!slug) return fallback;
  return (
    <WorkspaceProvider slug={slug} fallback={fallback}>
      <CreateIssueProvider>
        {children}
        <CreateIssueDialog />
      </CreateIssueProvider>
    </WorkspaceProvider>
  );
}
