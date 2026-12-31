"use client";

import type { api } from "@kumo-toban/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { Check, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { IssueRow } from "@/components/issues/issue-row";
import { type IssueRowData, sortIssueRows } from "@/components/issues/issue-rows";
import { AddButton, SectionHeading } from "@/components/issues/section-heading";
import { useIssueOrder } from "@/components/keyboard-navigation-context";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { daysBetween, shortDate } from "@/lib/date-utils";
import { currentMilestone, isMilestoneDone, milestonesInOrder } from "@/lib/projects";
import { cn } from "@/lib/utils";
import { MilestoneDialog } from "@/components/projects/milestone-dialog";

export type Project = NonNullable<FunctionReturnType<typeof api.projects.getById>>;

const MAX_LEFT = 10;

/** The project's milestones, and the issues left in the one being worked towards. */
export function ProjectOverview({
  project,
  issues,
  issuesHref,
  canEdit,
  selectedIssueId,
  onIssueClick,
}: {
  project: Project;
  issues: IssueRowData[] | undefined;
  /** The Issues tab, for one milestone's issues or for all of them. */
  issuesHref: (milestoneId?: string) => string;
  canEdit: boolean;
  selectedIssueId: string | null;
  onIssueClick: (issueId: string) => void;
}) {
  const [editing, setEditing] = React.useState<Project["milestones"][number] | "new" | null>(null);
  const milestones = milestonesInOrder(project.milestones);
  const current = currentMilestone(milestones);
  // Without issues in it there is nothing left to list, so every open issue is listed instead.
  const listed = current?.issueCount ? current : undefined;
  const left = sortIssueRows(
    (issues ?? []).filter(
      (i) => i.statusType !== "completed" && i.statusType !== "cancelled" && (!listed || i.milestoneId === listed._id),
    ),
    "priority",
  );
  const shown = left.slice(0, MAX_LEFT);
  useIssueOrder(shown);

  return (
    <>
      <section>
        {milestones.length === 0 ? (
          canEdit && (
            <div className="-mx-2.5">
              <AddButton onClick={() => setEditing("new")}>Add milestone</AddButton>
            </div>
          )
        ) : (
          <>
            <SectionHeading title="Milestones" count={`${milestones.filter(isMilestoneDone).length} of ${milestones.length}`}>
              {canEdit && (
                <Button variant="ghost" size="icon-sm" aria-label="Add milestone" title="Add milestone" onClick={() => setEditing("new")}>
                  <Plus />
                </Button>
              )}
            </SectionHeading>
            <ul className="@container">
              {milestones.map((milestone) => (
                <MilestoneRow
                  key={milestone._id}
                  milestone={milestone}
                  isCurrent={milestone === current}
                  href={issuesHref(milestone._id)}
                  onEdit={canEdit ? () => setEditing(milestone) : undefined}
                />
              ))}
            </ul>
          </>
        )}
        <MilestoneDialog projectId={project._id} milestone={editing} onClose={() => setEditing(null)} />
      </section>

      {left.length > 0 && (
        <section>
          <SectionHeading title={listed ? `Left in ${listed.name}` : "Open issues"} count={left.length}>
            <Button variant="ghost" size="sm" className="font-normal" render={<Link href={issuesHref(listed?._id) as any} />}>
              See all {listed ? listed.issueCount : project.issueStats.total}
            </Button>
          </SectionHeading>
          <div className="@container divide-y border-b">
            {shown.map((issue) => (
              <IssueRow key={issue._id} issue={issue} isSelected={selectedIssueId === issue._id} onClick={() => onIssueClick(issue._id)} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function MilestoneRow({
  milestone,
  isCurrent,
  href,
  onEdit,
}: {
  milestone: Project["milestones"][number];
  isCurrent: boolean;
  href: string;
  onEdit?: () => void;
}) {
  const { name, targetDate, issueCount, completedCount } = milestone;
  const isDone = isMilestoneDone(milestone);
  const isLate = !isDone && targetDate !== undefined && daysBetween(Date.now(), targetDate) < 0;
  return (
    <li
      aria-current={isCurrent ? "step" : undefined}
      className={cn("group/milestone flex h-11 items-center gap-3 border-b px-3 text-[13px]", isCurrent && "bg-selected")}
    >
      {isDone ? (
        <Check role="img" aria-label="Done" className="size-4 shrink-0 text-(--success)" />
      ) : (
        <span aria-hidden className={cn("mx-[3px] size-2.5 shrink-0 rotate-45 rounded-[1px]", isCurrent ? "bg-foreground" : "bg-muted-foreground")} />
      )}
      <span className="flex min-w-0 flex-1 items-center gap-1">
        <Link href={href as any} className={cn("truncate font-medium hover:underline", isDone && "font-normal text-muted-foreground")}>
          {name}
        </Link>
        {onEdit && (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Edit ${name}`}
            title="Edit milestone"
            onClick={onEdit}
            className="shrink-0 text-muted-foreground opacity-0 group-hover/milestone:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <Pencil />
          </Button>
        )}
      </span>
      <ProgressBar done={completedCount} total={issueCount} className="w-[140px] @max-lg:hidden" />
      <span className="w-14 shrink-0 text-right text-muted-foreground tabular-nums">
        {issueCount === 0 ? "Empty" : `${completedCount} of ${issueCount}`}
      </span>
      <span
        className={cn(
          "min-w-14 shrink-0 text-right whitespace-nowrap text-muted-foreground tabular-nums",
          isCurrent && "text-foreground",
          isLate && "font-medium text-destructive",
        )}
      >
        {targetDate !== undefined && shortDate(targetDate)}
      </span>
    </li>
  );
}
