"use client";

import React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { cn } from "@/lib/utils";
import type { DateColumn } from "@/components/projects/timeline-utils";
import { TimelineBar, type TimelineIssue } from "@/components/projects/timeline-bar";

export type MilestoneGroup = {
  milestone: { _id: string; name: string; targetDate?: number } | null;
  issues: TimelineIssue[];
};

interface TimelineGridProps {
  groups: MilestoneGroup[];
  columns: DateColumn[];
  viewMode: "week" | "month";
  onIssueClick: (issueId: string) => void;
}

// ---------------------------------------------------------------------------
// Header group computation
// ---------------------------------------------------------------------------

type HeaderGroup = {
  label: string;
  span: number; // number of columns this group spans
  widthPx: number;
};

function computeHeaderGroups(columns: DateColumn[]): HeaderGroup[] {
  const groups: HeaderGroup[] = [];
  let i = 0;

  while (i < columns.length) {
    const groupLabel = columns[i].groupLabel;
    let span = 0;
    let widthPx = 0;

    while (i < columns.length && columns[i].groupLabel === groupLabel) {
      span++;
      widthPx += columns[i].width;
      i++;
    }

    groups.push({ label: groupLabel, span, widthPx });
  }

  return groups;
}

// ---------------------------------------------------------------------------
// Today line / milestone target line position helpers
// ---------------------------------------------------------------------------

function getTodayOffsetPx(columns: DateColumn[]): number | null {
  let offset = 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    const colDate = new Date(col.date);
    colDate.setHours(0, 0, 0, 0);

    if (colDate.getTime() === today.getTime()) {
      // Center of today's column
      return offset + col.width / 2;
    }

    offset += col.width;
  }

  // If today isn't in a column, try interpolating between columns (week view edge case)
  let cumOffset = 0;
  for (let i = 0; i < columns.length - 1; i++) {
    const colDate = new Date(columns[i].date);
    colDate.setHours(0, 0, 0, 0);
    const nextDate = new Date(columns[i + 1].date);
    nextDate.setHours(0, 0, 0, 0);

    if (today >= colDate && today < nextDate) {
      const diffMs = today.getTime() - colDate.getTime();
      const spanMs = nextDate.getTime() - colDate.getTime();
      const fraction = diffMs / spanMs;
      return cumOffset + fraction * columns[i].width;
    }

    cumOffset += columns[i].width;
  }

  return null;
}

function getMilestoneTargetOffsetPx(
  targetDate: number,
  columns: DateColumn[]
): number | null {
  const target = new Date(targetDate);
  target.setHours(0, 0, 0, 0);

  let offset = 0;
  for (let i = 0; i < columns.length; i++) {
    const colDate = new Date(columns[i].date);
    colDate.setHours(0, 0, 0, 0);

    if (colDate.getTime() === target.getTime()) {
      return offset + columns[i].width / 2;
    }

    // Check if target falls between this column and next
    if (i < columns.length - 1) {
      const nextDate = new Date(columns[i + 1].date);
      nextDate.setHours(0, 0, 0, 0);

      if (target > colDate && target < nextDate) {
        const diffMs = target.getTime() - colDate.getTime();
        const spanMs = nextDate.getTime() - colDate.getTime();
        const fraction = diffMs / spanMs;
        return offset + fraction * columns[i].width;
      }
    }

    offset += columns[i].width;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Row height constant
// ---------------------------------------------------------------------------

const ROW_HEIGHT = 40; // px per issue row
const GROUP_HEADER_HEIGHT = 36; // px for milestone group header row

// ---------------------------------------------------------------------------
// TimelineGrid component
// ---------------------------------------------------------------------------

export function TimelineGrid({
  groups,
  columns,
  viewMode,
  onIssueClick,
}: TimelineGridProps) {
  const totalWidth = columns.reduce((sum, col) => sum + col.width, 0);
  const headerGroups = computeHeaderGroups(columns);
  const columnWidth = columns.length > 0 ? columns[0].width : 70;

  // Collapsed milestone group IDs
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());

  // Scroll sync refs
  const headerScrollRef = React.useRef<HTMLDivElement>(null);
  const bodyScrollRef = React.useRef<HTMLDivElement>(null);
  const sidebarRef = React.useRef<HTMLDivElement>(null);
  const gridBodyRef = React.useRef<HTMLDivElement>(null);

  // Flag to prevent scroll sync feedback loops
  const isSyncingHorizontal = React.useRef(false);
  const isSyncingVertical = React.useRef(false);

  // Horizontal scroll sync: header <-> body
  const handleHeaderScroll = React.useCallback(() => {
    if (isSyncingHorizontal.current) return;
    isSyncingHorizontal.current = true;
    if (bodyScrollRef.current && headerScrollRef.current) {
      bodyScrollRef.current.scrollLeft = headerScrollRef.current.scrollLeft;
    }
    isSyncingHorizontal.current = false;
  }, []);

  const handleBodyHorizontalScroll = React.useCallback(() => {
    if (isSyncingHorizontal.current) return;
    isSyncingHorizontal.current = true;
    if (headerScrollRef.current && bodyScrollRef.current) {
      headerScrollRef.current.scrollLeft = bodyScrollRef.current.scrollLeft;
    }
    isSyncingHorizontal.current = false;
  }, []);

  // Vertical scroll sync: sidebar <-> gridBody
  const handleSidebarScroll = React.useCallback(() => {
    if (isSyncingVertical.current) return;
    isSyncingVertical.current = true;
    if (gridBodyRef.current && sidebarRef.current) {
      gridBodyRef.current.scrollTop = sidebarRef.current.scrollTop;
    }
    isSyncingVertical.current = false;
  }, []);

  const handleGridBodyScroll = React.useCallback(() => {
    if (isSyncingVertical.current) return;
    isSyncingVertical.current = true;
    if (sidebarRef.current && gridBodyRef.current) {
      sidebarRef.current.scrollTop = gridBodyRef.current.scrollTop;
    }
    // Also sync horizontal scroll to header
    handleBodyHorizontalScroll();
    isSyncingVertical.current = false;
  }, [handleBodyHorizontalScroll]);

  const toggleCollapsed = React.useCallback((milestoneId: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(milestoneId)) {
        next.delete(milestoneId);
      } else {
        next.add(milestoneId);
      }
      return next;
    });
  }, []);

  // Today line position
  const todayOffset = getTodayOffsetPx(columns);

  // Milestone target date offsets: map milestoneId -> offsetPx
  const milestoneTargetOffsets = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const group of groups) {
      if (group.milestone?._id && group.milestone.targetDate != null) {
        const offset = getMilestoneTargetOffsetPx(
          group.milestone.targetDate,
          columns
        );
        if (offset !== null) {
          map.set(group.milestone._id, offset);
        }
      }
    }
    return map;
  }, [groups, columns]);

  // Build flat rows for sidebar and grid body
  // Each row is either a group header or an issue row
  type SidebarRow =
    | { kind: "group"; group: MilestoneGroup }
    | { kind: "issue"; issue: TimelineIssue; groupId: string };

  const rows = React.useMemo<SidebarRow[]>(() => {
    const result: SidebarRow[] = [];
    for (const group of groups) {
      const groupId = group.milestone?._id ?? "no-milestone";
      result.push({ kind: "group", group });
      if (!collapsed.has(groupId)) {
        for (const issue of group.issues) {
          result.push({ kind: "issue", issue, groupId });
        }
      }
    }
    return result;
  }, [groups, collapsed]);

  return (
    <div className="flex h-full overflow-hidden">
      {/* ------------------------------------------------------------------ */}
      {/* Left Sidebar                                                         */}
      {/* ------------------------------------------------------------------ */}
      <div className="w-[220px] shrink-0 flex flex-col border-r border-border overflow-hidden">
        {/* Sidebar header spacer — matches the two-row date header */}
        <div
          className="shrink-0 border-b border-border bg-muted/30"
          style={{ height: 56 }}
        />

        {/* Sidebar rows */}
        <div
          ref={sidebarRef}
          className="flex-1 overflow-y-auto overflow-x-hidden"
          onScroll={handleSidebarScroll}
        >
          {rows.map((row, idx) => {
            if (row.kind === "group") {
              const groupId = row.group.milestone?._id ?? "no-milestone";
              const isCollapsed = collapsed.has(groupId);
              const issueCount = row.group.issues.length;
              const milestoneName = row.group.milestone?.name ?? "No Milestone";

              return (
                <div
                  key={`group-${groupId}-${idx}`}
                  className="flex items-center gap-1.5 px-2 border-b border-border bg-muted/20 cursor-pointer select-none hover:bg-accent transition-colors"
                  style={{ height: GROUP_HEADER_HEIGHT }}
                  onClick={() => toggleCollapsed(groupId)}
                >
                  {isCollapsed ? (
                    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="text-[12px] font-medium truncate flex-1">
                    {milestoneName}
                  </span>
                  <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">
                    {issueCount}
                  </span>
                </div>
              );
            }

            // Issue row
            return (
              <div
                key={`issue-${row.issue._id}`}
                className="flex items-center gap-1.5 px-3 border-b border-border/60 hover:bg-accent transition-colors cursor-pointer"
                style={{ height: ROW_HEIGHT }}
                onClick={() => onIssueClick(row.issue._id)}
              >
                <span className="text-[10px] tabular-nums text-foreground-subtlest shrink-0">
                  {row.issue.identifier}
                </span>
                <span className="min-w-0 flex-1 text-[12px] truncate text-foreground/80">
                  {row.issue.title}
                </span>
                {row.issue.holder && (
                  <span role="img" aria-label={`${row.issue.holder.name ?? "Unknown"} has it now`} title={`${row.issue.holder.name ?? "Unknown"} has it now`}>
                    <PersonAvatar person={row.issue.holder} hasIt />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* Right: Header + Grid body                                           */}
      {/* ------------------------------------------------------------------ */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Date header — horizontally scrollable, synced with body */}
        <div
          ref={headerScrollRef}
          className="shrink-0 overflow-x-auto overflow-y-hidden border-b border-border scrollbar-none"
          style={{ height: 56 }}
          onScroll={handleHeaderScroll}
        >
          <div style={{ width: totalWidth, minWidth: totalWidth }}>
            {/* Row 1: group labels (Week 13 / March) */}
            <div className="flex border-b border-border/50" style={{ height: 28 }}>
              {headerGroups.map((grp, i) => (
                <div
                  key={`hgrp-${i}`}
                  className="shrink-0 flex items-center justify-center border-r border-border/40 last:border-r-0"
                  style={{ width: grp.widthPx }}
                >
                  <span className="text-[11px] font-medium text-muted-foreground truncate px-1">
                    {grp.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Row 2: individual column labels */}
            <div className="flex" style={{ height: 28 }}>
              {columns.map((col, i) => (
                <div
                  key={`hcol-${i}`}
                  className={cn(
                    "shrink-0 flex items-center justify-center border-r border-border/30 last:border-r-0",
                    col.isToday && "bg-primary",
                    col.isWeekend && !col.isToday && "bg-muted/30"
                  )}
                  style={{ width: col.width }}
                >
                  <span
                    className={cn(
                      "text-[10px] truncate px-0.5",
                      col.isToday
                        ? "text-primary-foreground font-semibold"
                        : "text-muted-foreground"
                    )}
                  >
                    {col.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Grid body — scrollable both ways */}
        <div
          ref={bodyScrollRef}
          className="flex-1 overflow-auto"
          onScroll={handleGridBodyScroll}
        >
          <div
            ref={gridBodyRef}
            className="relative"
            style={{ width: totalWidth, minWidth: totalWidth }}
          >
            {/* Column background stripes */}
            <div
              className="absolute inset-0 flex pointer-events-none"
              aria-hidden="true"
            >
              {columns.map((col, i) => (
                <div
                  key={`stripe-${i}`}
                  className={cn(
                    "shrink-0 border-r border-border/20 last:border-r-0",
                    col.isWeekend && "bg-muted/15"
                  )}
                  style={{ width: col.width, height: "100%" }}
                />
              ))}
            </div>

            {/* Today vertical line */}
            {todayOffset !== null && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-primary pointer-events-none z-10"
                style={{ left: todayOffset }}
                aria-hidden="true"
              />
            )}

            {/* Milestone target date lines */}
            {Array.from(milestoneTargetOffsets.entries()).map(
              ([milestoneId, offsetPx]) => (
                <div
                  key={`target-${milestoneId}`}
                  className="absolute top-0 bottom-0 w-px pointer-events-none z-10"
                  style={{
                    left: offsetPx,
                    borderLeft: "1.5px dashed var(--discovery)",
                  }}
                  aria-hidden="true"
                />
              )
            )}

            {/* Rows */}
            {rows.map((row, idx) => {
              if (row.kind === "group") {
                const groupId = row.group.milestone?._id ?? "no-milestone";

                return (
                  <div
                    key={`gbody-group-${groupId}-${idx}`}
                    className="flex items-center border-b border-border bg-muted/10 relative"
                    style={{ height: GROUP_HEADER_HEIGHT }}
                  >
                    {/* Milestone name label at left edge */}
                    <span className="ml-2 text-[11px] font-medium text-foreground-subtlest select-none">
                      {row.group.milestone?.name ?? "No Milestone"}
                    </span>
                  </div>
                );
              }

              // Issue row with Gantt bar
              return (
                <div
                  key={`gbody-issue-${row.issue._id}`}
                  className="relative border-b border-border/60"
                  style={{ height: ROW_HEIGHT }}
                >
                  <TimelineBar
                    issue={row.issue}
                    columnWidth={columnWidth}
                    totalColumns={columns.length}
                    onClick={() => onIssueClick(row.issue._id)}
                  />
                </div>
              );
            })}

            {/* Ensure grid is tall enough when empty */}
            {rows.length === 0 && (
              <div
                className="flex items-center justify-center text-[12px] text-foreground-subtlest"
                style={{ height: 200 }}
              >
                No issues to display
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
