"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { type Cycle, CycleDialog } from "@/components/cycles/cycle-dialog";
import { StatusMark } from "@/components/issues/status-mark";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { GroupHeading } from "@/components/ui/group-heading";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { useFoldedGroups } from "@/hooks/use-folded-groups";
import { useNow } from "@/hooks/use-now";
import { cycleCounts, cycleDates, cycleTiming } from "@/lib/cycles";

const GROUPS = [
  { status: "active", label: "Active", type: "started" },
  { status: "draft", label: "Draft", type: undefined },
  { status: "completed", label: "Completed", type: "completed" },
] as const;

export default function CyclesPage() {
  const { workspaceId, slug, role } = useWorkspace();
  const cycles = useQuery(api.cycles.list, { workspaceId });
  const folded = useFoldedGroups();
  const [createOpen, setCreateOpen] = React.useState(false);

  const newCycle = role !== "viewer" && (
    <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
      <Plus />
      New cycle
    </Button>
  );

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Cycles" actions={newCycle} />
      {!cycles ? (
        <div className="flex flex-col gap-1 p-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : cycles.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-16">
          <EmptyState
            icon={RefreshCw}
            title="No cycles yet"
            description="A cycle is a week or two with the issues you mean to finish in it."
            action={newCycle}
          />
        </div>
      ) : (
        <div className="@container">
          {GROUPS.map(({ status, label, type }) => {
            const id = `cycle:${status}`;
            const inGroup = cycles.filter((c) => c.status === status);
            if (inGroup.length === 0) return null;
            const isOpen = folded.isOpen(id);
            return (
              <section key={status} aria-label={label}>
                <GroupHeading icon={<StatusMark type={type} />} label={label} count={inGroup.length} isOpen={isOpen} onToggle={() => folded.toggle(id)} />
                {isOpen && (
                  <ul className="divide-y border-b">
                    {inGroup.map((cycle) => (
                      <CycleRow key={cycle._id} cycle={cycle} href={`/${slug}/cycles/${cycle._id}`} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      <CycleDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}

function CycleRow({ cycle, href }: { cycle: Cycle; href: string }) {
  const now = useNow();
  const { total, done, started } = cycleCounts(cycle);
  const isActive = cycle.status === "active";
  return (
    <li>
      <Link
        href={href as any}
        className="flex h-11 items-center gap-4 pr-5 pl-11 text-[13px] hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        <span className="min-w-0 flex-1 truncate font-medium">{cycle.name}</span>
        {isActive && <ProgressBar done={done} started={started} total={total} className="w-36 @max-3xl:hidden" />}
        <span className="w-28 shrink-0 text-right text-muted-foreground tabular-nums @max-lg:w-auto">
          {/* What was not done has moved out of a completed cycle, so there is no "of" to give. */}
          {cycle.status === "completed" ? `${done} done` : isActive ? `${done} of ${total} done` : `${total} ${total === 1 ? "issue" : "issues"}`}
        </span>
        <span className="w-36 shrink-0 text-right whitespace-nowrap text-muted-foreground @max-2xl:hidden">{cycleDates(cycle, now)}</span>
        <span className="w-36 shrink-0 truncate text-right text-muted-foreground @max-lg:hidden">{cycleTiming(cycle, now)}</span>
      </Link>
    </li>
  );
}
