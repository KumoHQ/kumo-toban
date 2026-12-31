"use client";

import type { ReactNode } from "react";
import { missingRoles } from "@/lib/cycles";
import { daysBetween, shortDate } from "@/lib/date-utils";
import { cn } from "@/lib/utils";
import { CrewStrip } from "@/components/issues/crew-strip";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { PriorityIcon } from "@/components/issues/priority-icon";

/** The two columns of a page with a `SideIssues`. */
export const WITH_SIDE = "lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]";

/** Issues that need a look, in a column of their own beside the page. It goes under it where there is one column. */
export function SideIssues({
  title,
  issues,
  now,
  selectedIssueId,
  onIssueClick,
  action,
}: {
  title: string;
  issues: IssueRowData[];
  now: number;
  selectedIssueId: string | null;
  onIssueClick: (issueId: string) => void;
  action?: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="max-lg:border-t lg:sticky lg:top-[52px] lg:h-[calc(100svh-52px)] lg:overflow-y-auto lg:border-l"
    >
      <div className="sticky top-0 z-10 flex h-[52px] items-center gap-2 border-b bg-background px-3.5 text-[13px]">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-muted-foreground tabular-nums">{issues.length}</span>
        {action}
      </div>
      <ul>
        {issues.map((issue) => (
          <li key={issue._id} className="border-b">
            <IssueCard issue={issue} now={now} isSelected={issue._id === selectedIssueId} onClick={() => onIssueClick(issue._id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function IssueCard({ issue, now, isSelected, onClick }: { issue: IssueRowData; now: number; isSelected: boolean; onClick: () => void }) {
  const isLate = issue.dueDate !== undefined && daysBetween(now, issue.dueDate) < 0;
  const missing = missingRoles(issue.crew);
  return (
    <button
      type="button"
      aria-current={isSelected || undefined}
      onClick={onClick}
      className={cn(
        "flex w-full cursor-pointer flex-col gap-1 px-3.5 py-3 text-left text-[13px] hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        isSelected && "bg-accent",
      )}
    >
      <span className="flex w-full items-center gap-2 text-muted-foreground">
        <PriorityIcon priority={issue.priority} />
        <span className="tabular-nums">{issue.identifier}</span>
        <CrewStrip crew={issue.crew} className="ml-auto" />
      </span>
      <span className="line-clamp-2 font-medium">{issue.title}</span>
      {(missing || issue.dueDate !== undefined) && (
        <span className="text-muted-foreground">
          {missing}
          {missing && issue.dueDate !== undefined && ". "}
          {issue.dueDate !== undefined && <span className={cn(isLate && "text-destructive")}>Due {shortDate(issue.dueDate, now)}</span>}
        </span>
      )}
    </button>
  );
}
