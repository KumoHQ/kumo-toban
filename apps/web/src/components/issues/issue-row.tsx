"use client";

import * as React from "react";
import { MessageSquare } from "lucide-react";
import { PriorityIcon } from "@/components/issues/priority-icon";
import { IssueTypeIcon, issueTypeConfig } from "@/components/issues/issue-type-icon";
import { StatusBadge } from "@/components/issues/status-badge";
import { StatusMark } from "@/components/issues/status-mark";
import { CrewStrip } from "@/components/issues/crew-strip";
import { LabelChip } from "@/components/issues/label-chip";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { IssueActionsMenu } from "@/components/issues/issue-actions-menu";
import { copyIssueLink } from "@/components/issues/issue-detail";
import { useWorkspace } from "@/components/workspace-provider";
import { formatRelativeDate } from "@/lib/date-utils";
import type { IssueRowData } from "@/components/issues/issue-rows";

const MAX_LABELS = 2;

/** One 36px line. It sits in a `@container`, and drops detail as that narrows so the title keeps its room. */
export function IssueRow({
  issue,
  isSelected,
  onClick,
  showCheckbox,
  isChecked,
  onCheckToggle,
  showTeam,
  showStatusName,
}: {
  issue: IssueRowData;
  isSelected?: boolean;
  onClick?: () => void;
  showCheckbox?: boolean;
  isChecked?: boolean;
  onCheckToggle?: () => void;
  // Cross-team views only. Inside a team's own list every row would carry the
  // same chip, which is noise.
  showTeam?: boolean;
  /** Where the row is not under a heading that names its status. */
  showStatusName?: boolean;
}) {
  // On the dashboard each issue carries its own workspace.
  const { slug: pageSlug } = useWorkspace();
  const slug = issue.workspace?.slug ?? pageSlug;
  const due = issue.dueDate ? formatRelativeDate(issue.dueDate) : null;
  const extraLabels = issue.labels.slice(MAX_LABELS);

  // J and K move the open issue from anywhere, so bring its row along.
  const rowRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (isSelected) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isSelected]);

  return (
    // Not a <button>: the row nests interactive controls (checkbox, actions
    // menu), and nested buttons are invalid HTML that breaks hydration.
    <div
      ref={rowRef}
      role="button"
      tabIndex={0}
      aria-current={isSelected || undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick?.();
        }
      }}
      className={cn(
        "group flex h-9 w-full cursor-pointer scroll-mt-11 items-center gap-2.5 pr-5 pl-3 text-left text-[13px] transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        isSelected && "bg-accent",
        isChecked && "bg-selected hover:bg-selected-hovered",
      )}
    >
      <span className="flex size-4 shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
        {showCheckbox && (
          <Checkbox
            checked={isChecked}
            onCheckedChange={() => onCheckToggle?.()}
            aria-label={`Select ${issue.identifier}`}
            className="cursor-pointer opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-checked:opacity-100 [@media(hover:none)]:opacity-100"
          />
        )}
      </span>
      <PriorityIcon priority={issue.priority} />
      <span
        className="w-[4.5rem] shrink-0 truncate text-xs text-muted-foreground tabular-nums hover:text-foreground hover:underline @max-lg:hidden"
        onClick={(e) => {
          e.stopPropagation();
          if (issue.identifier) copyIssueLink(slug, issue.identifier);
        }}
        title="Click to copy link"
      >
        {issue.identifier}
      </span>
      {showStatusName ? (
        <StatusBadge name={issue.status} type={issue.statusType} role={issue.statusRole} className="w-28 shrink-0 @max-lg:w-auto @max-lg:[&>span]:hidden" />
      ) : (
        <StatusMark type={issue.statusType} role={issue.statusRole} label={issue.status} />
      )}

      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="truncate font-medium">{issue.title}</span>
        {/* Takes no room until the row is hovered or the menu has focus. Its dialogs know the page's workspace only. */}
        {!issue.workspace && (
          <IssueActionsMenu
            issueId={issue._id}
            teamId={issue.teamId}
            className="w-0 overflow-hidden group-hover:w-6 focus-visible:w-6 data-[popup-open]:w-6 [@media(hover:none)]:w-6"
          />
        )}
      </span>

      {issue.parentIssueIdentifier && (
        <span className="shrink-0 text-xs text-foreground-subtlest @max-3xl:hidden" title="Parent issue">
          ↳ {issue.parentIssueIdentifier}
        </span>
      )}
      {issue.type !== "story" && (
        <span className="shrink-0 @max-2xl:hidden" role="img" aria-label={issueTypeConfig[issue.type].label} title={issueTypeConfig[issue.type].label}>
          <IssueTypeIcon type={issue.type} className="size-3.5" />
        </span>
      )}
      {issue.labels.length > 0 && (
        <span className="flex max-w-56 shrink-0 items-center gap-1 @max-3xl:hidden">
          {issue.labels.slice(0, MAX_LABELS).map((label) => (
            <LabelChip key={label._id} label={label} />
          ))}
          {extraLabels.length > 0 && (
            <span className="text-xs text-foreground-subtlest" title={extraLabels.map((l) => l.name).join(", ")}>
              +{extraLabels.length}
            </span>
          )}
        </span>
      )}
      {showTeam && issue.teamName && (
        <span className="max-w-48 shrink-0 truncate rounded-sm border px-1.5 py-0.5 text-[11px] text-muted-foreground @max-2xl:hidden">
          {issue.teamName}
        </span>
      )}
      {/* Keeps its width when empty, so the labels line up. */}
      <span className="flex w-8 shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums @max-3xl:hidden">
        {issue.commentCount > 0 && (
          <>
            <MessageSquare aria-hidden className="size-3.5" />
            {issue.commentCount}
            <span className="sr-only">{issue.commentCount === 1 ? "comment" : "comments"}</span>
          </>
        )}
      </span>
      {issue.isArchived && (
        <Badge variant="outline" className="text-xs text-muted-foreground @max-lg:hidden">
          Archived
        </Badge>
      )}

      <span
        className={cn(
          "w-16 shrink-0 text-right text-xs text-muted-foreground @max-lg:w-auto",
          due?.overdue && "font-medium text-destructive",
        )}
      >
        {due?.text}
      </span>
      <CrewStrip crew={issue.crew} collapse />
    </div>
  );
}
