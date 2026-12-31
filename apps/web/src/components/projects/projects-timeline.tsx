"use client";

import type { api } from "@kumo-toban/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import * as React from "react";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { GroupHeading } from "@/components/ui/group-heading";
import { useNow } from "@/hooks/use-now";
import { shortDate, startOfDay } from "@/lib/date-utils";
import { isMilestoneDone, milestonesInOrder, projectSpan, type ProjectStatus, timelineMonths } from "@/lib/projects";
import { cn } from "@/lib/utils";
import { ProjectStatusMark } from "@/components/projects/project-status-mark";
import { progressText } from "@/components/projects/projects-list";

export type ListedProject = FunctionReturnType<typeof api.projects.list>[number];
export type ProjectGroup = { id: string; status: ProjectStatus; label: string; projects: ListedProject[]; isOpen: boolean };

/** The whole span, and the part of it that is done. */
const BARS: Record<ProjectStatus, [span: string, done: string]> = {
  in_progress: ["bg-(--lozenge-inprogress-bg)", "bg-(--information)"],
  planned: ["border border-dashed border-input bg-background", "bg-input"],
  paused: ["bg-border", "bg-input"],
  completed: ["bg-(--lozenge-success-bg)", "bg-(--success)"],
  cancelled: ["bg-border", "bg-input"],
};

/** The name column. It stays put while the months scroll under it. */
const NAME = "sticky left-0 z-[3] w-56 shrink-0 border-r bg-background lg:w-[340px]";
const MONTH_WIDTH = 168; // px, at least: past this the months scroll

/**
 * Projects as bars over months, by status. The solid part of a bar is the
 * share of issues done, not time passed: compare it with the Today line.
 */
export function ProjectsTimeline({
  groups,
  hrefFor,
  onToggle,
}: {
  groups: ProjectGroup[];
  hrefFor: (projectId: string) => string;
  onToggle: (groupId: string) => void;
}) {
  const now = useNow();
  const { months, end } = timelineMonths(groups.flatMap((g) => g.projects), now);
  const start = months[0]!;
  const percent = (timestamp: number) => ((timestamp - start) / (end - start)) * 100;
  const today = startOfDay(now) + 43_200_000; // the middle of the day
  const date = new Date(now);
  // Beside a month's first or last days the chip hangs on one side of the line, clear of the next name.
  const isEarly = date.getDate() <= 10;
  const isLate = date.getDate() >= 24;

  // Opens at today, with a little of what came before.
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = scroller.current;
    const line = el?.querySelector<HTMLElement>("[data-today]");
    if (el && line) el.scrollLeft = line.offsetLeft - el.clientWidth / 3;
  }, []);

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
      <div className="relative" style={{ minWidth: `calc(14rem + ${months.length * MONTH_WIDTH}px)` }}>
        <div className="sticky top-0 z-[5] flex h-9 border-b bg-background text-xs text-muted-foreground">
          <div className={cn(NAME, "flex items-center px-5")}>Project</div>
          <div className="relative flex-1">
            {months.map((month) => {
              const isNow = new Date(month).getMonth() === date.getMonth() && new Date(month).getFullYear() === date.getFullYear();
              return (
                <span
                  key={month}
                  className={cn("absolute top-1/2 -translate-y-1/2 pl-2 whitespace-nowrap", isNow && isEarly && "sr-only")}
                  style={{ left: `${percent(month)}%` }}
                >
                  {monthName(month, month === start, date)}
                </span>
              );
            })}
            <span
              className={cn(
                "absolute top-1/2 z-[1] -translate-y-1/2 rounded-sm bg-primary px-1.5 py-0.5 font-medium whitespace-nowrap text-primary-foreground",
                isLate ? "-translate-x-full" : !isEarly && "-translate-x-1/2",
              )}
              style={{ left: `${percent(today)}%` }}
            >
              {shortDate(now, now)}
            </span>
          </div>
        </div>

        {/* The month lines and today, once, behind every row. */}
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-56 z-[1] lg:left-[340px]">
          {months.slice(1).map((month) => (
            <span key={month} className="absolute inset-y-0 w-px bg-border" style={{ left: `${percent(month)}%` }} />
          ))}
          <span data-today className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-primary" style={{ left: `${percent(today)}%` }} />
        </div>

        {groups.map((group) => (
          <section key={group.status} aria-label={group.label}>
            <GroupHeading
              icon={<ProjectStatusMark status={group.status} />}
              label={group.label}
              count={group.projects.length}
              isOpen={group.isOpen}
              onToggle={() => onToggle(group.id)}
              className="relative z-[4]"
            />
            {group.isOpen && (
              <ul>
                {group.projects.map((project) => (
                  <li key={project._id}>
                    <Link
                      href={hrefFor(project._id) as any}
                      className="group/row flex h-[72px] border-b text-[13px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                    >
                      <span className={cn(NAME, "flex flex-col justify-center gap-1 pr-4 pl-11 group-hover/row:bg-accent")}>
                        <span className="truncate font-semibold">{project.name}</span>
                        <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                          <PersonAvatar person={project.lead} />
                          <span className="sr-only">Lead: {project.lead?.name ?? "nobody"}. </span>
                          <span className="truncate tabular-nums">
                            {progressText(project)}
                            {!hasDates(project) && ", no dates"}
                          </span>
                        </span>
                      </span>
                      <Lane project={project} percent={percent} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function monthName(month: number, isFirst: boolean, today: Date): string {
  const date = new Date(month);
  const saysYear = date.getMonth() === 0 || (isFirst && date.getFullYear() !== today.getFullYear());
  return date.toLocaleDateString("en-US", { month: "short", year: saysYear ? "numeric" : undefined });
}

function hasDates(project: ListedProject): boolean {
  return projectSpan(project) !== null || project.milestones.some((m) => m.targetDate !== undefined);
}

function Lane({ project, percent }: { project: ListedProject; percent: (timestamp: number) => number }) {
  const { startDate, targetDate, status, issueCount, completedIssueCount } = project;
  const span = projectSpan(project);
  const milestones = milestonesInOrder(project.milestones).filter((m) => m.targetDate !== undefined && !isMilestoneDone(m));
  const [whole, done] = BARS[status];
  const dates = [startDate && `starts ${shortDate(startDate)}`, targetDate && `target ${shortDate(targetDate)}`].filter(Boolean).join(", ");

  return (
    <span className="relative z-[2] flex-1">
      {span && (
        <span
          title={dates}
          className={cn("absolute top-5 h-3 min-w-3 overflow-hidden rounded-sm", whole)}
          style={{ left: `${percent(span.start)}%`, width: `${percent(span.end) - percent(span.start)}%` }}
        >
          <span className="sr-only">{dates}</span>
          {completedIssueCount > 0 && (
            <span className={cn("absolute inset-y-0 left-0 rounded-sm", done)} style={{ width: `${(completedIssueCount / issueCount) * 100}%` }} />
          )}
        </span>
      )}
      {milestones.map((milestone, i) => {
        const left = percent(milestone.targetDate!);
        const next = milestones[i + 1]?.targetDate;
        return (
          // It ends where the next one starts, so two close together never write over each other. Too close, and only the mark shows.
          <span
            key={milestone._id}
            title={`${milestone.name}, ${shortDate(milestone.targetDate!)}`}
            className="@container absolute top-[42px] flex h-4 -translate-x-[6px] items-center gap-1.5 text-xs text-muted-foreground"
            style={{ left: `${left}%`, width: `${(next === undefined ? 100 : percent(next)) - left}%` }}
          >
            <span aria-hidden className="mx-0.5 size-2 shrink-0 rotate-45 rounded-[1px] bg-muted-foreground" />
            <span className="truncate pr-1 @max-[5rem]:sr-only">{milestone.name}</span>
          </span>
        );
      })}
    </span>
  );
}
