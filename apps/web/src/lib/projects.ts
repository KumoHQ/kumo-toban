import { startOfDay } from "@/lib/date-utils";

/** In the order the lists show them: what is moving first, what is over last. */
export const PROJECT_STATUSES = {
  in_progress: "In progress",
  planned: "Planned",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
} as const;

export type ProjectStatus = keyof typeof PROJECT_STATUSES;

export type Milestone = { _id: string; name: string; targetDate?: number; issueCount: number; completedCount: number };

/** By date, as they are met. The ones without a date come last, in the order they were added. */
export function milestonesInOrder<M extends Milestone>(milestones: M[]): M[] {
  return [...milestones].sort((a, b) => (a.targetDate ?? Infinity) - (b.targetDate ?? Infinity) || 0); // Infinity - Infinity is NaN
}

export function isMilestoneDone({ issueCount, completedCount }: Milestone): boolean {
  return issueCount > 0 && completedCount === issueCount;
}

/** The one being worked towards: the first unfinished one with issues in it, or else the first unfinished one. */
export function currentMilestone<M extends Milestone>(milestones: M[]): M | undefined {
  const open = milestonesInOrder(milestones).filter((m) => !isMilestoneDone(m));
  return open.find((m) => m.issueCount > 0) ?? open[0];
}

const MIN_MONTHS = 5;

/** The months a timeline of these projects covers: whole ones, today among them, at least five. */
export function timelineMonths(
  projects: { startDate?: number; targetDate?: number; milestones: { targetDate?: number }[] }[],
  now: number,
): { months: number[]; end: number } {
  const dates = projects
    .flatMap((p) => [p.startDate, p.targetDate, ...p.milestones.map((m) => m.targetDate)])
    .filter((d) => d !== undefined);
  const first = new Date(Math.min(now, ...dates));
  const last = new Date(Math.max(now, ...dates));
  const count = Math.max(
    MIN_MONTHS,
    (last.getFullYear() - first.getFullYear()) * 12 + last.getMonth() - first.getMonth() + 1,
  );
  const month = (i: number) => new Date(first.getFullYear(), first.getMonth() + i, 1).getTime();
  return { months: Array.from({ length: count }, (_, i) => month(i)), end: month(count) };
}

/** A project's days on a timeline, the last one included. Null without dates; one day where only one is set. */
export function projectSpan({ startDate, targetDate }: { startDate?: number; targetDate?: number }) {
  const start = startDate ?? targetDate;
  const end = targetDate ?? startDate;
  if (start === undefined || end === undefined) return null;
  const last = new Date(startOfDay(Math.max(start, end)));
  return { start: startOfDay(start), end: last.setDate(last.getDate() + 1) };
}
