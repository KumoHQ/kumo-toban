"use client";

import React from "react";
import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { Person } from "@/lib/crew";
import { cn } from "@/lib/utils";
import {
  computeColumns,
  computeBarPosition,
  formatDateRange,
  getWeekStart,
} from "@/components/projects/timeline-utils";
import { TimelineGrid, type MilestoneGroup } from "@/components/projects/timeline-grid";
import type { TimelineIssue } from "@/components/projects/timeline-bar";

export type TimelineIssueData = {
  _id: string;
  identifier: string;
  title: string;
  status: string;
  statusType: "unstarted" | "started" | "completed" | "cancelled";
  priority: "urgent" | "high" | "medium" | "low" | "none";
  startDate?: number;
  dueDate?: number;
  milestoneId?: string;
  holder?: Person;
};

export type TimelineMilestoneData = {
  _id: string;
  name: string;
  targetDate?: number;
};

interface ProjectTimelineProps {
  issues: TimelineIssueData[];
  milestones: TimelineMilestoneData[];
  onIssueClick: (issueId: string) => void;
}

export function ProjectTimeline({
  issues,
  milestones,
  onIssueClick,
}: ProjectTimelineProps) {
  const [viewMode, setViewMode] = React.useState<"week" | "month">("week");
  const [viewStart, setViewStart] = React.useState<Date>(() =>
    getWeekStart(new Date())
  );

  const columns = computeColumns(viewStart, viewMode);

  // Navigation handlers
  const goToday = React.useCallback(() => {
    setViewStart(getWeekStart(new Date()));
  }, []);

  const goPrev = React.useCallback(() => {
    setViewStart((prev) => {
      if (viewMode === "week") {
        const d = new Date(prev);
        d.setDate(d.getDate() - 7);
        return d;
      } else {
        const d = new Date(prev);
        d.setMonth(d.getMonth() - 1);
        return d;
      }
    });
  }, [viewMode]);

  const goNext = React.useCallback(() => {
    setViewStart((prev) => {
      if (viewMode === "week") {
        const d = new Date(prev);
        d.setDate(d.getDate() + 7);
        return d;
      } else {
        const d = new Date(prev);
        d.setMonth(d.getMonth() + 1);
        return d;
      }
    });
  }, [viewMode]);

  // Compute date range label from columns
  const dateRangeLabel = React.useMemo(() => {
    if (columns.length === 0) return "";
    const firstDate = columns[0].date;
    const lastCol = columns[columns.length - 1];
    // For month view, end of last week column is +6 days from Monday
    const lastDate =
      viewMode === "month"
        ? (() => {
            const d = new Date(lastCol.date);
            d.setDate(d.getDate() + 6);
            return d;
          })()
        : lastCol.date;
    return formatDateRange(firstDate, lastDate);
  }, [columns, viewMode]);

  // Build milestone groups
  const groups = React.useMemo<MilestoneGroup[]>(() => {
    // Map milestoneId -> issues
    const milestoneIssueMap = new Map<string, TimelineIssueData[]>();
    const noMilestoneIssues: TimelineIssueData[] = [];

    for (const issue of issues) {
      if (issue.milestoneId) {
        const existing = milestoneIssueMap.get(issue.milestoneId);
        if (existing) {
          existing.push(issue);
        } else {
          milestoneIssueMap.set(issue.milestoneId, [issue]);
        }
      } else {
        noMilestoneIssues.push(issue);
      }
    }

    const result: MilestoneGroup[] = [];

    // Add milestone groups (in milestone order, only if they have issues)
    for (const milestone of milestones) {
      const milestoneIssues = milestoneIssueMap.get(milestone._id);
      if (!milestoneIssues || milestoneIssues.length === 0) continue;

      const timelineIssues: TimelineIssue[] = milestoneIssues.map((issue) => {
        const pos = computeBarPosition(issue, columns, viewMode);
        return {
          ...issue,
          startCol: pos.startCol,
          endCol: pos.endCol,
          barType: pos.barType,
        };
      });

      result.push({
        milestone: {
          _id: milestone._id,
          name: milestone.name,
          targetDate: milestone.targetDate,
        },
        issues: timelineIssues,
      });
    }

    // Add "no milestone" group last (only if it has issues)
    if (noMilestoneIssues.length > 0) {
      const timelineIssues: TimelineIssue[] = noMilestoneIssues.map(
        (issue) => {
          const pos = computeBarPosition(issue, columns, viewMode);
          return {
            ...issue,
            startCol: pos.startCol,
            endCol: pos.endCol,
            barType: pos.barType,
          };
        }
      );

      result.push({
        milestone: null,
        issues: timelineIssues,
      });
    }

    return result;
  }, [issues, milestones, columns, viewMode]);

  // Empty state checks
  const hasIssues = issues.length > 0;
  const hasIssuesWithDates = issues.some(
    (issue) => issue.startDate !== undefined || issue.dueDate !== undefined
  );

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border shrink-0">
        {/* Left side */}
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={goToday}>
            Today
          </Button>
          <Button variant="ghost" size="sm" className="px-1.5" onClick={goPrev}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-[13px] text-muted-foreground min-w-[180px]">
            {dateRangeLabel}
          </span>
          <Button variant="ghost" size="sm" className="px-1.5" onClick={goNext}>
            <ChevronRight className="size-4" />
          </Button>
        </div>

        {/* Right side: Week / Month toggle */}
        <div className="flex items-center rounded-md border border-border overflow-hidden">
          <Button
            variant={viewMode === "week" ? "secondary" : "ghost"}
            size="sm"
            className={cn(
              "rounded-none border-0 h-7 text-[12px]",
              viewMode === "week" && "font-medium"
            )}
            onClick={() => setViewMode("week")}
          >
            Week
          </Button>
          <div className="w-px h-4 bg-border" />
          <Button
            variant={viewMode === "month" ? "secondary" : "ghost"}
            size="sm"
            className={cn(
              "rounded-none border-0 h-7 text-[12px]",
              viewMode === "month" && "font-medium"
            )}
            onClick={() => setViewMode("month")}
          >
            Month
          </Button>
        </div>
      </div>

      {/* Main content */}
      {!hasIssues ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            icon={CalendarRange}
            title="Nothing on the timeline"
            description="Create issues and set dates to see them plotted here."
          />
        </div>
      ) : !hasIssuesWithDates ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState
            icon={CalendarRange}
            title="No dates set"
            description="Add start dates or due dates to your issues to see them on the timeline."
          />
        </div>
      ) : (
        <>
          {/* Timeline grid */}
          <div className="flex-1 overflow-hidden">
            <TimelineGrid
              groups={groups}
              columns={columns}
              viewMode={viewMode}
              onIssueClick={onIssueClick}
            />
          </div>

          {/* Legend footer */}
          <div className="flex items-center gap-4 border-t px-4 py-2 text-[11px] text-muted-foreground shrink-0">
            <div className="flex items-center gap-1.5">
              <div className="h-1 w-3 rounded-sm bg-[var(--muted-foreground)]" />
              <span>Todo</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-1 w-3 rounded-sm bg-[var(--information)]" />
              <span>In Progress</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-1 w-3 rounded-sm bg-[var(--success)]" />
              <span>Done</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-[var(--warning)]">&#9670;</span>
              <span>Due date only</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="h-2.5 w-[2px] bg-primary" />
              <span>Today</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
