"use client";

import { RefreshCw } from "lucide-react";
import { useNow } from "@/hooks/use-now";
import { startOfDay } from "@/lib/date-utils";
import { daysAhead } from "@/lib/my-issues";
import { cn } from "@/lib/utils";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { StatusMark } from "@/components/issues/status-mark";

const MAX_ISSUES = 3;

/** Today and the four days after it: which open issues are due, and which Cycles end. Nothing at all to show, nothing drawn. */
export function WeekStrip({
  issues,
  cycles,
  onIssueClick,
}: {
  issues: IssueRowData[];
  cycles: { name: string; endDate: number; status: string }[];
  onIssueClick: (issueId: string) => void;
}) {
  const now = useNow();
  const today = startOfDay(now);
  const open = issues.filter((i) => i.statusType !== "completed" && i.statusType !== "cancelled");
  const overdue = open.filter((i) => i.dueDate !== undefined && startOfDay(i.dueDate) < today).length;
  const days = daysAhead(open, cycles.filter((c) => c.status !== "completed"), now);
  if (!overdue && days.every((d) => d.issues.length === 0 && d.cycles.length === 0)) return null;

  return (
    <div className="shrink-0 overflow-x-auto px-5 pt-4 pb-3">
      <ol aria-label="Due in the next days" className="grid auto-cols-[minmax(12rem,1fr)] grid-flow-col gap-2">
        {days.map((day) => {
          const isToday = day.date === today;
          const more = day.issues.length - MAX_ISSUES;
          return (
            <li
              key={day.date}
              className={cn(
                "flex min-h-28 min-w-0 flex-col rounded-lg border px-3 pt-2.5 pb-2 text-xs",
                isToday && "border-selected-border bg-selected",
              )}
            >
              <h2 className="mb-1.5 flex justify-between text-[13px] font-medium">
                <span className={cn("text-muted-foreground", isToday && "font-semibold text-foreground")}>
                  {new Date(day.date).toLocaleDateString("en-US", { weekday: "short" })} {new Date(day.date).getDate()}
                </span>
                {isToday && <span>Today</span>}
              </h2>
              {day.issues.slice(0, MAX_ISSUES).map((issue) => (
                <button
                  key={issue._id}
                  type="button"
                  title={issue.title}
                  onClick={() => onIssueClick(issue._id)}
                  className={cn(
                    "-mx-1 flex h-6 min-w-0 cursor-pointer items-center gap-1.5 rounded-sm px-1 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    isToday && "hover:bg-selected-hovered",
                  )}
                >
                  <StatusMark type={issue.statusType} role={issue.statusRole} label={issue.status} />
                  <span className="shrink-0 text-muted-foreground tabular-nums">{issue.identifier}</span>
                  <span className="truncate">{issue.title}</span>
                </button>
              ))}
              {more > 0 && <p className="py-1 text-muted-foreground">{more} more</p>}
              {day.cycles.map((name) => (
                <p key={name} className="flex h-6 items-center gap-1.5">
                  <RefreshCw className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{name} ends</span>
                </p>
              ))}
              {isToday && overdue > 0 && <p className="py-1 font-medium text-destructive">{overdue} overdue</p>}
              {!day.issues.length && !day.cycles.length && !(isToday && overdue > 0) && (
                <p className="py-1 text-muted-foreground">Nothing due</p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
