"use client";

import * as React from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CornerDownRight } from "lucide-react";
import { copyIssueLink } from "@/components/issues/issue-detail";
import { cn } from "@/lib/utils";
import { formatRelativeDate } from "@/lib/date-utils";
import { CrewStrip } from "@/components/issues/crew-strip";
import { IssueActionsMenu } from "@/components/issues/issue-actions-menu";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { IssueTypeIcon, issueTypeConfig } from "@/components/issues/issue-type-icon";
import { LabelChip } from "@/components/issues/label-chip";
import { PriorityIcon } from "@/components/issues/priority-icon";

export function BoardCard({
  issue,
  isSelected,
  onClick,
  workspaceSlug,
}: {
  issue: IssueRowData;
  isSelected?: boolean;
  onClick?: () => void;
  workspaceSlug?: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, node } = useSortable({ id: issue._id });
  const slug = issue.workspace?.slug ?? workspaceSlug;
  const due = issue.dueDate ? formatRelativeDate(issue.dueDate) : null;
  const hasChips = issue.labels.length > 0 || issue.type !== "story" || issue.subIssues;

  // The panel takes part of the board's width, so bring the open card back into view.
  React.useEffect(() => {
    if (isSelected) node.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [isSelected, node]);

  return (
    // Not a <button>: the card nests its own buttons (actions menu), and
    // nested buttons are invalid HTML. dnd-kit's `attributes` already supply
    // role="button" and tabIndex.
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onClick={onClick}
      {...attributes}
      {...listeners}
      // Enter opens the card; Space picks it up (see useBoardSensors).
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" && !isDragging) onClick?.();
        else listeners?.onKeyDown?.(e);
      }}
      aria-current={isSelected || undefined}
      className={cn(
        "group flex w-full cursor-pointer flex-col gap-2 rounded-lg bg-card p-3 text-left text-[13px] shadow-raised transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        isSelected && "bg-accent ring-1 ring-input",
        isDragging && "opacity-50 shadow-overlay",
      )}
    >
      <div className="-mb-1 flex h-5 items-center gap-1.5">
        <span
          className="truncate text-xs text-muted-foreground tabular-nums hover:text-foreground hover:underline"
          onClick={(e) => {
            e.stopPropagation();
            if (slug && issue.identifier) copyIssueLink(slug, issue.identifier);
          }}
          title="Click to copy link"
        >
          {issue.identifier}
        </span>
        <span className="flex-1" />
        {/* Its dialogs know the page's workspace only, and the dashboard's cards are from any. */}
        {!issue.workspace && <IssueActionsMenu issueId={issue._id} teamId={issue.teamId} className="size-5" />}
        <PriorityIcon priority={issue.priority} />
      </div>
      <span className="line-clamp-3 font-medium break-words">{issue.title}</span>
      {hasChips && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {issue.labels.map((label) => (
            <LabelChip key={label._id} label={label} />
          ))}
          {issue.type !== "story" && (
            <span className="inline-flex items-center gap-1">
              <IssueTypeIcon type={issue.type} className="size-3.5" />
              {issueTypeConfig[issue.type].label}
            </span>
          )}
          {issue.subIssues && (
            <span
              className="inline-flex items-center gap-1 tabular-nums"
              title={`${issue.subIssues.done} of ${issue.subIssues.total} sub-issues done`}
            >
              <CornerDownRight className="size-3.5" />
              {issue.subIssues.done}/{issue.subIssues.total}
            </span>
          )}
        </div>
      )}
      <div className="flex h-6 items-center justify-between gap-2 pl-0.5">
        <CrewStrip crew={issue.crew} />
        {due && (
          <span className={cn("text-xs text-muted-foreground", due.overdue && "font-medium text-destructive")}>{due.text}</span>
        )}
      </div>
    </div>
  );
}
