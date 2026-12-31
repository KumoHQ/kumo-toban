"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BarChart3 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { FinishedByCycle } from "@/components/analytics/finished-by-cycle";
import { MAIN } from "@/components/detail-page";
import { Holders } from "@/components/issues/holders";
import { inListOrder } from "@/components/issues/issue-ads";
import { PRIORITIES } from "@/components/issues/issue-fields";
import { issueRows, sortIssueRows, statesOf } from "@/components/issues/issue-rows";
import { PriorityIcon, priorityConfig } from "@/components/issues/priority-icon";
import { SectionHeading } from "@/components/issues/section-heading";
import { SideIssues, WITH_SIDE } from "@/components/issues/side-issues";
import { StatusMark } from "@/components/issues/status-mark";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { useIssueOrder } from "@/components/keyboard-navigation-context";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { useNow } from "@/hooks/use-now";
import { CREW_LABELS, peopleById } from "@/lib/crew";
import { daysBetween, roughTime } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

const issuesText = (n: number, word = "") => `${n} ${word}${n === 1 ? "issue" : "issues"}`;

/** Where the whole workspace's open work is, how long each Role takes, and how much gets finished. */
export default function AnalyticsPage() {
  const { workspaceId, slug } = useWorkspace();
  const now = useNow();
  const { selectedIssueId, openIssue } = useIssueParams();
  const issues = useQuery(api.analytics.openIssues, { workspaceId });
  const times = useQuery(api.analytics.timeWithRoles, { workspaceId });
  const members = useQuery(api.members.list, { workspaceId });
  const cycles = useQuery(api.cycles.list, { workspaceId });

  const open = issueRows(issues ?? [], peopleById(members));
  const overdue = sortIssueRows(open.filter((i) => i.dueDate !== undefined && daysBetween(now, i.dueDate) < 0), "dueDate");
  const held = open.filter((i) => i.statusRole); // or someone should have it
  useIssueOrder(overdue);

  // The list has the newest first; time goes from left to right.
  const finished = (cycles ?? []).filter((c) => c.status === "completed").slice(0, 8).reverse();
  const running = cycles?.find((c) => c.status === "active");
  const cycleHref = (cycle: { _id: string }) => `/${slug}/cycles/${cycle._id}`;

  const isLoading = !issues || !times || !members || !cycles;
  const isEmpty = !isLoading && open.length + times.issues + finished.length === 0 && !running;

  return (
    <div className="flex min-h-svh min-w-0 flex-1 flex-col">
      <PageHeader title="Analytics" className="z-20 h-[52px] bg-background md:sticky md:top-0" />
      {isLoading && (
        <div aria-busy="true" aria-label="Loading analytics" className={`${MAIN} flex flex-col gap-8 pt-6`}>
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {isEmpty && (
        <EmptyState
          icon={BarChart3}
          title="Nothing to show yet"
          description="Once there are issues, this page shows who has them, what is overdue and how long each step takes."
          className="flex-1"
        />
      )}
      {!isLoading && !isEmpty && (
        <div className={cn("grid flex-1 grid-cols-1", overdue.length > 0 && WITH_SIDE)}>
          <div className={`${MAIN} flex flex-col gap-8 pt-6 pb-10`}>
            <p className="text-2xl leading-[31px] font-semibold text-balance">
              {open.length === 0 ? "No open issues" : issuesText(open.length, "open ")}
              {open.length > 0 && (overdue.length > 0 ? `, ${overdue.length} overdue` : ", none overdue")}
            </p>

            {open.length > 0 && (
              <section>
                <SectionHeading title="Who has them" />
                {held.length > 0 && <Holders open={held} />}
                {held.length < open.length && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {open.length - held.length} {held.length > 0 && "more "}in {statesOf(open.filter((i) => !i.statusRole)).map((s) => s.name).join(", ")}, where nobody has an issue yet.
                  </p>
                )}
              </section>
            )}

            {times.roles.length > 0 && (
              <section>
                <SectionHeading title="How long each role has an issue" />
                <RoleTimes roles={times.roles} />
                <p className="mt-2 text-xs text-muted-foreground">
                  {times.issues === 1 ? "From one finished issue" : `Median of the ${times.issues} newest finished issues`}, weekends included.
                </p>
              </section>
            )}

            {(finished.length > 0 || running) && (
              <section>
                <SectionHeading title="Finished in each cycle">
                  {running && (
                    <Button variant="ghost" size="sm" className="-mx-2.5 font-normal" nativeButton={false} render={<Link href={cycleHref(running) as any} />}>
                      {running.name} is running
                    </Button>
                  )}
                </SectionHeading>
                {finished.length > 1 ? (
                  <FinishedByCycle cycles={finished} hrefFor={cycleHref} />
                ) : (
                  <p className="text-[13px] text-muted-foreground">Shows up once two cycles are completed.</p>
                )}
              </section>
            )}

            {open.length > 0 && (
              <div className="@container">
                <div className="grid gap-x-10 gap-y-8 @md:grid-cols-2">
                  <Counts
                    title="Open by status"
                    rows={inListOrder(statesOf(open)).map((state) => ({
                      label: state.name,
                      icon: <StatusMark type={state.type} role={state.role} />,
                      count: open.filter((i) => i.status === state.name).length,
                    }))}
                  />
                  <Counts
                    title="Open by priority"
                    rows={PRIORITIES.map((priority) => ({
                      label: priorityConfig[priority].label,
                      icon: <PriorityIcon priority={priority} />,
                      count: open.filter((i) => i.priority === priority).length,
                    }))}
                  />
                </div>
              </div>
            )}
          </div>

          {overdue.length > 0 && <SideIssues title="Overdue" issues={overdue} now={now} selectedIssueId={selectedIssueId} onIssueClick={openIssue} />}
        </div>
      )}
    </div>
  );
}

function RoleTimes({ roles }: { roles: FunctionReturnType<typeof api.analytics.timeWithRoles>["roles"] }) {
  const longest = Math.max(1, ...roles.map((r) => r.median));
  return (
    <ul className="@container text-[13px]">
      {roles.map(({ role, median, issues }) => (
        <li key={role} className="flex min-h-8 items-center gap-2.5">
          <span className="w-14 shrink-0">{CREW_LABELS[role]}</span>
          <span className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              aria-hidden
              style={{ "--share": median / longest } as React.CSSProperties}
              className="h-3 min-w-0.5 rounded-r-[3px] bg-(--information) w-[calc(var(--share)*(100%-6.5rem))] @md:w-[calc(var(--share)*(100%-11rem))]"
            />
            <span className="shrink-0 tabular-nums">
              <span className="font-semibold">{roughTime(median)}</span>
              <span className="ml-2.5 text-muted-foreground @max-md:hidden">{issuesText(issues)}</span>
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What there is of each, without the ones there are none of. */
function Counts({ title, rows }: { title: string; rows: { label: string; icon: React.ReactNode; count: number }[] }) {
  return (
    <section>
      <SectionHeading title={title} />
      <ul className="text-[13px]">
        {rows.map(
          ({ label, icon, count }) =>
            count > 0 && (
              <li key={label} className="flex min-h-8 items-center gap-2.5 border-b last:border-b-0">
                {/* The name is written beside it. */}
                <span aria-hidden className="contents">
                  {icon}
                </span>
                <span className="min-w-0 flex-1 truncate">{label}</span>
                <span className="font-semibold tabular-nums">{count}</span>
              </li>
            ),
        )}
      </ul>
    </section>
  );
}
