"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { ArrowRight, ListPlus } from "lucide-react";
import { toast } from "sonner";
import { MAIN } from "@/components/detail-page";
import { Holders } from "@/components/issues/holders";
import { type IssueRowData, sortIssueRows } from "@/components/issues/issue-rows";
import { SectionHeading } from "@/components/issues/section-heading";
import { SideIssues, WITH_SIDE } from "@/components/issues/side-issues";
import { useIssueOrder } from "@/components/keyboard-navigation-context";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useNow } from "@/hooks/use-now";
import { burndown, cycleCounts, cycleDates, cycleTiming } from "@/lib/cycles";
import { cn, getErrorMessage } from "@/lib/utils";
import { CycleChart } from "@/components/cycles/cycle-chart";
import type { Cycle } from "@/components/cycles/cycle-dialog";

const issuesText = (n: number) => `${n} ${n === 1 ? "issue" : "issues"}`;

function headline(cycle: Cycle, now: number): string {
  const { total, done } = cycleCounts(cycle);
  const timing = cycleTiming(cycle, now);
  // What was not done has moved out of a completed cycle, so there is no "of" to give.
  if (cycle.status === "completed") return `${done} done, ${timing}`;
  if (cycle.status === "draft" || total === 0) return `${total === 0 ? "No issues yet" : issuesText(total)}, ${timing}`;
  return `${done} of ${total} done, ${timing}`;
}

/** How the cycle is going, who has what is left, and what nobody has started. */
export function CycleOverview({
  cycle,
  next,
  open,
  canEdit,
  selectedIssueId,
  onIssueClick,
  onAddIssues,
}: {
  cycle: Cycle;
  /** The draft cycle that comes after this one. */
  next: Cycle | undefined;
  /** The open issues this person can see. The cycle can have more. */
  open: IssueRowData[] | undefined;
  canEdit: boolean;
  selectedIssueId: string | null;
  onIssueClick: (issueId: string) => void;
  onAddIssues: () => void;
}) {
  const now = useNow();
  const data = useQuery(api.analytics.burndownData, { workspaceId: cycle.workspaceId, cycleId: cycle._id });
  const counts = cycleCounts(cycle);
  const days = data && cycle.status !== "draft" ? burndown(cycle, data.snapshots, now) : [];
  const notStarted = sortIssueRows((open ?? []).filter((i) => i.statusType !== "started"), "priority");
  const hidden = open ? counts.open - open.length : 0;
  useIssueOrder(notStarted);

  return (
    <div className={cn("grid flex-1 grid-cols-1", notStarted.length > 0 && WITH_SIDE)}>
      <div className={`${MAIN} flex flex-col gap-8 pt-6 pb-10`}>
        <div>
          {/* The page header has no room for them below lg. */}
          <p className="mb-1 text-[13px] text-muted-foreground lg:hidden">{cycleDates(cycle, now)}</p>
          <h1 className="text-2xl leading-[31px] font-semibold text-balance">{headline(cycle, now)}</h1>
          {cycle.status === "active" && counts.total > 0 && (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {counts.open === 0
                ? "Nothing is left open."
                : `${counts.open} still open: ${counts.started} in progress and ${counts.notStarted} not started.`}
            </p>
          )}
        </div>

        {counts.total === 0 && cycle.status !== "completed" && (
          <EmptyState
            icon={ListPlus}
            title="Nothing in this cycle yet"
            description="Add the issues you mean to finish in it."
            action={
              canEdit && (
                <Button size="sm" variant="outline" onClick={onAddIssues}>
                  Add issues
                </Button>
              )
            }
          />
        )}

        {/* Not for a cycle nothing was ever in, which is all zeros. */}
        {days.some((d) => d.left !== undefined && (d.left > 0 || counts.total > 0)) && (
          <section>
            <SectionHeading title="Issues left" />
            <CycleChart days={days} now={now} />
          </section>
        )}

        {open && counts.open > 0 && (
          <section>
            <SectionHeading title={`Who has the ${counts.open === 1 ? "open issue" : `${counts.open} open issues`}`} />
            {open.length > 0 && <Holders open={open} />}
            {hidden > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {hidden} {open.length > 0 && "more "}in teams or projects you can't see.
              </p>
            )}
          </section>
        )}
      </div>

      {notStarted.length > 0 && (
        <SideIssues
          title="Not started"
          issues={notStarted}
          now={now}
          selectedIssueId={selectedIssueId}
          onIssueClick={onIssueClick}
          action={canEdit && next && cycle.status === "active" && <MoveOn cycle={cycle} next={next} issues={notStarted} />}
        />
      )}
    </div>
  );
}

function MoveOn({ cycle, next, issues }: { cycle: Cycle; next: Cycle; issues: IssueRowData[] }) {
  const addIssues = useMutation(api.cycles.addIssues);
  const issueIds = issues.map((i) => i._id as Id<"issues">);

  async function move(to: Cycle) {
    try {
      await addIssues({ cycleId: to._id, issueIds });
      if (to === next) {
        toast.success(`Moved ${issuesText(issueIds.length)} to ${next.name}`, { action: { label: "Undo", onClick: () => move(cycle) } });
      }
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to move the issues"));
    }
  }

  return (
    <Button variant="outline" size="sm" className="ml-auto max-w-52" onClick={() => move(next)}>
      <ArrowRight />
      <span className="truncate">Move to {next.name}</span>
    </Button>
  );
}
