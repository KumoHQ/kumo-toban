"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { Users } from "lucide-react";
import { use, type ReactNode } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

/** Waits for the team, so that its pages only have to draw it. */
export default function TeamSettingsLayout({ params, children }: { params: Promise<{ teamId: string }>; children: ReactNode }) {
  const { teamId } = use(params);
  const team = useQuery(api.teams.getById, { teamId: teamId as Id<"teams"> });
  if (team === undefined) {
    return (
      <div className="grid gap-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-60 w-full" />
      </div>
    );
  }
  if (team === null) return <EmptyState icon={Users} title="There is no such team" description="It may have been deleted." />;
  return children;
}
