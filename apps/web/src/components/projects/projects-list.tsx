"use client";

import Link from "next/link";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { ProgressBar } from "@/components/ui/progress-bar";
import { GroupHeading } from "@/components/ui/group-heading";
import { formatRelativeDate, shortDate } from "@/lib/date-utils";
import { cn } from "@/lib/utils";
import { ProjectStatusMark } from "@/components/projects/project-status-mark";
import type { ListedProject, ProjectGroup } from "@/components/projects/projects-timeline";

/** Projects one to a line, by status. Detail goes as the list narrows, so the name keeps its room. */
export function ProjectsList({
  groups,
  hrefFor,
  onToggle,
}: {
  groups: ProjectGroup[];
  hrefFor: (projectId: string) => string;
  onToggle: (groupId: string) => void;
}) {
  return (
    <div className="@container">
      {groups.map((group) => (
        <section key={group.status} aria-label={group.label}>
          <GroupHeading
            icon={<ProjectStatusMark status={group.status} />}
            label={group.label}
            count={group.projects.length}
            isOpen={group.isOpen}
            onToggle={() => onToggle(group.id)}
          />
          {group.isOpen && (
            <ul className="divide-y border-b">
              {group.projects.map((project) => (
                <li key={project._id}>
                  <Link
                    href={hrefFor(project._id) as any}
                    className="flex h-11 items-center gap-4 pr-5 pl-11 text-[13px] hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">{project.name}</span>
                    <ProgressBar
                      done={project.completedIssueCount}
                      started={project.startedIssueCount}
                      total={project.issueCount}
                      className="w-36 @max-2xl:hidden"
                    />
                    <span className="w-24 shrink-0 text-right text-muted-foreground tabular-nums @max-md:w-auto">
                      {progressText(project)}
                    </span>
                    <Target project={project} />
                    <PersonAvatar person={project.lead} />
                    <span className="w-32 truncate text-muted-foreground @max-3xl:sr-only">{project.lead?.name ?? "No lead"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function Target({ project: { targetDate, status } }: { project: ListedProject }) {
  const isOver = status === "completed" || status === "cancelled";
  const isLate = targetDate !== undefined && !isOver && formatRelativeDate(targetDate).overdue;
  return (
    <span className={cn("w-24 shrink-0 text-right text-muted-foreground @max-lg:hidden", isLate && "font-medium text-destructive")}>
      {targetDate !== undefined && (
        <>
          <span className="sr-only">Target </span>
          {shortDate(targetDate)}
        </>
      )}
    </span>
  );
}

export function progressText({ issueCount, completedIssueCount }: ListedProject): string {
  return issueCount === 0 ? "No issues" : `${completedIssueCount} of ${issueCount} done`;
}
