"use client";

import * as React from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useRouter } from "next/navigation";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { Skeleton } from "@/components/ui/skeleton";

type WorkspaceContextValue = {
  workspaceId: Id<"workspaces">;
  workspace: {
    _id: Id<"workspaces">;
    name: string;
    slug: string;
    logo?: string;
    logoUrl?: string;
    ownerId: Id<"users">;
    isArchived?: boolean;
    hiddenFromDashboard?: boolean;
    role: string;
  };
  role: string;
  slug: string;
};

const WorkspaceContext = React.createContext<WorkspaceContextValue | null>(null);

export function useWorkspace() {
  const context = React.useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider.");
  }
  return context;
}

function WorkspaceLoadingSkeleton() {
  return (
    <div className="flex h-svh w-full items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-32" />
      </div>
    </div>
  );
}

/** Inside another one it only changes which workspace its children see. */
export function WorkspaceProvider({
  slug,
  fallback = <WorkspaceLoadingSkeleton />,
  children,
}: {
  slug: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const isInner = React.useContext(WorkspaceContext) !== null;
  const router = useRouter();
  const { isLoading: signingIn } = useConvexAuth();
  const workspace = useQuery(api.workspaces.getBySlug, { slug });
  // While the sign-in is still settling, the query answers "no access" to people who have it.
  const noAccess = workspace === null && !signingIn;

  // A workspace can get another web address while people are in it: they go there with it.
  const [openId, setOpenId] = React.useState<Id<"workspaces"> | null>(null);
  if (workspace && workspace._id !== openId) setOpenId(workspace._id);
  const workspaces = useQuery(api.workspaces.list, noAccess && openId ? {} : "skip");
  const newSlug = workspaces?.find((w) => w?._id === openId)?.slug;
  const isGone = noAccess && (!openId || (!!workspaces && !newSlug));

  React.useEffect(() => {
    if (isGone) router.push("/");
    else if (newSlug) router.replace((window.location.pathname.replace(`/${slug}`, `/${newSlug}`) + window.location.search) as any);
  }, [isGone, newSlug, slug, router]);

  // Persist last workspace slug so the home page can redirect back here
  React.useEffect(() => {
    if (workspace && !isInner) {
      document.cookie = `last-workspace-slug=${slug};path=/;max-age=${60 * 60 * 24 * 365};samesite=lax`;
    }
  }, [workspace, slug, isInner]);

  // Loading, or on the way out because there is no such workspace or no access to it
  if (!workspace) return fallback;

  const contextValue: WorkspaceContextValue = {
    workspaceId: workspace._id,
    workspace: workspace as WorkspaceContextValue["workspace"],
    role: workspace.role,
    slug,
  };

  return (
    <WorkspaceContext.Provider value={contextValue}>
      {children}
    </WorkspaceContext.Provider>
  );
}
