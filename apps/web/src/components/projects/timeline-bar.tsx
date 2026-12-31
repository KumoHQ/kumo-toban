"use client";

import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PriorityIcon } from "@/components/issues/priority-icon";
import type { Person } from "@/lib/crew";
import { getStatusColors } from "@/components/projects/timeline-utils";

export type TimelineIssue = {
  _id: string;
  identifier: string;
  title: string;
  status: string;
  statusType: "unstarted" | "started" | "completed" | "cancelled";
  priority: "urgent" | "high" | "medium" | "low" | "none";
  startDate?: number;
  dueDate?: number;
  milestoneId?: string;
  /** Who has it now. */
  holder?: Person;
  startCol: number | null;
  endCol: number | null;
  barType: "range" | "marker" | "none";
};

interface TimelineBarProps {
  issue: TimelineIssue;
  columnWidth: number;
  totalColumns: number;
  onClick: () => void;
}

function formatBarDate(timestamp?: number): string {
  if (!timestamp) return "";
  return new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function isOverdue(issue: TimelineIssue): boolean {
  if (!issue.dueDate) return false;
  if (issue.statusType === "completed" || issue.statusType === "cancelled") {
    return false;
  }
  return issue.dueDate < Date.now();
}

function TooltipBody({ issue }: { issue: TimelineIssue }) {
  const dateRange =
    issue.startDate && issue.dueDate
      ? `${formatBarDate(issue.startDate)} → ${formatBarDate(issue.dueDate)}`
      : issue.startDate
        ? `Starts ${formatBarDate(issue.startDate)}`
        : issue.dueDate
          ? `Due ${formatBarDate(issue.dueDate)}`
          : null;

  return (
    <div className="flex flex-col gap-1 min-w-[160px]">
      <div className="flex items-center gap-1.5">
        <span className="text-background/75 text-[10px] tabular-nums shrink-0">
          {issue.identifier}
        </span>
        <PriorityIcon priority={issue.priority} className="size-3 shrink-0 text-current" />
      </div>
      <span className="font-medium leading-snug">{issue.title}</span>
      <span className="text-background/75 capitalize text-[11px]">
        {issue.status}
      </span>
      {dateRange && (
        <span className="text-background/75 text-[11px]">{dateRange}</span>
      )}
      {issue.holder && (
        <span className="text-background/75 text-[11px]">
          {issue.holder.name ?? "Unknown"} has it now
        </span>
      )}
    </div>
  );
}

export function TimelineBar({
  issue,
  columnWidth,
  totalColumns,
  onClick,
}: TimelineBarProps) {
  // No dates set — render placeholder text
  if (issue.barType === "none") {
    return (
      <span className="text-[11px] italic text-foreground-subtlest select-none">
        No dates set
      </span>
    );
  }

  const overdue = isOverdue(issue);
  const colors = overdue
    ? { bg: "bg-[var(--lozenge-removed-bg)]", border: "border-[var(--destructive)]", text: "text-[var(--destructive)]" }
    : getStatusColors(issue.statusType);

  // Diamond marker — single date
  if (issue.barType === "marker") {
    const leftPx =
      issue.startCol !== null
        ? issue.startCol * columnWidth
        : issue.endCol !== null
          ? issue.endCol * columnWidth
          : 0;

    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            render={<button type="button" />}
            onClick={onClick}
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-4 rotate-45 rounded-sm border cursor-pointer hover:opacity-80 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            style={{ left: leftPx }}
          >
            <span className={cn("block size-full rounded-[2px]", colors.bg, colors.border, "border")} />
          </TooltipTrigger>
          <TooltipContent side="top" align="center">
            <TooltipBody issue={issue} />
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  // Gantt bar — range
  const startCol = issue.startCol ?? 0;
  const endCol = issue.endCol ?? startCol;

  const leftPx = startCol * columnWidth;
  const widthPx = (endCol - startCol + 1) * columnWidth;
  const showTitle = widthPx > 120;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={<button type="button" />}
          onClick={onClick}
          className={cn(
            "absolute top-1/2 -translate-y-1/2 h-6 rounded border flex items-center gap-1.5 px-2 cursor-pointer",
            "hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            "overflow-hidden whitespace-nowrap",
            colors.bg,
            colors.border,
          )}
          style={{ left: leftPx, width: widthPx }}
        >
          <PriorityIcon priority={issue.priority} className={cn("size-3 shrink-0", colors.text)} />
          {showTitle && (
            <span className={cn("text-[11px] font-medium truncate flex-1", colors.text)}>
              <span className="opacity-60 mr-1">{issue.identifier}</span>
              {issue.title}
            </span>
          )}
        </TooltipTrigger>
        <TooltipContent side="top" align="start">
          <TooltipBody issue={issue} />
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
