"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { ProgressBar } from "@/components/ui/progress-bar";
import { useWorkspace } from "@/components/workspace-provider";
import { useNow } from "@/hooks/use-now";
import { cycleCounts, cycleTiming } from "@/lib/cycles";

/** How the workspace's running cycle is going, above a team's issues. Nothing between cycles. */
export function CycleStrip() {
  const { workspaceId, slug } = useWorkspace();
  const cycle = useQuery(api.cycles.getActive, { workspaceId });
  const now = useNow();
  if (!cycle) return null;
  const { total, done, started } = cycleCounts(cycle);

  return (
    <Link
      href={`/${slug}/cycles/${cycle._id}` as any}
      className="@container shrink-0 border-b text-[13px] text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
    >
      <span className="flex h-10 items-center gap-3 px-5">
        <span className="truncate font-semibold text-foreground">{cycle.name}</span>
        <ProgressBar done={done} started={started} total={total} className="w-55 @max-3xl:w-30 @max-sm:w-16" />
        <span className="shrink-0 tabular-nums">{total === 0 ? "No issues yet" : `${done} of ${total} done`}</span>
        <span className="shrink-0 @max-3xl:hidden">{cycleTiming(cycle, now)}</span>
        <ChevronRight aria-hidden className="ml-auto size-4 shrink-0" />
      </span>
    </Link>
  );
}
