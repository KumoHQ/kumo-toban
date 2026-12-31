import type { Role } from "@kumo-toban/backend/convex/lib/roles";
import type { Crew, Person } from "@/lib/crew";
import { daysBetween, shortDate, startOfDay } from "@/lib/date-utils";

type CycleStats = { total: number; completed: number; started: number; cancelled: number; remaining: number };
type Cycle = { status: "draft" | "active" | "completed"; startDate: number; endDate: number; completedAt?: number; stats: CycleStats };

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** "Sep 14 to 25", "Sep 28 to Oct 9", "Mar 3 to 14, 2025". */
export function cycleDates({ startDate, endDate }: Pick<Cycle, "startDate" | "endDate">, now = Date.now()): string {
  const [start, end] = [new Date(startDate), new Date(endDate)];
  const isOneMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const [firstDay] = shortDate(startDate, now).split(", ");
  const [lastDay, year] = shortDate(endDate, now).split(", ");
  return `${firstDay} to ${isOneMonth ? end.getDate() : lastDay}${year ? `, ${year}` : ""}`;
}

/** Where a cycle is in time: "5 days left", today and its last day included. */
export function cycleTiming(cycle: Cycle, now = Date.now()): string {
  if (cycle.status === "completed") return `completed ${shortDate(cycle.completedAt ?? cycle.endDate, now)}`;
  if (cycle.status === "draft") {
    const days = daysBetween(now, cycle.startDate);
    return days > 1 ? `starts in ${days} days` : days === 1 ? "starts tomorrow" : days === 0 ? "starts today" : `was to start ${shortDate(cycle.startDate, now)}`;
  }
  const left = daysBetween(now, cycle.endDate) + 1;
  return left > 1 ? `${left} days left` : left === 1 ? "last day" : `ended ${plural(1 - left, "day")} ago`;
}

/** What a cycle comes to. Cancelled issues are left out of it: they were neither done nor left. */
export function cycleCounts({ stats }: Pick<Cycle, "stats">) {
  return {
    total: stats.total - stats.cancelled,
    done: stats.completed,
    started: stats.started,
    open: stats.remaining,
    notStarted: stats.remaining - stats.started,
  };
}

export type BurndownDay = { date: number; left?: number; pace?: number };

/**
 * Issues left on each weekday of a cycle, up to today, and the even pace from
 * the first count to nothing on the last day. A snapshot is taken as its day
 * begins, and once more when the cycle is completed; until then `cycle.stats`
 * is the count now. Weekends are left out, so work done on one shows on the Monday.
 */
export function burndown(cycle: Cycle, snapshots: { date: string; remaining: number }[], now = Date.now()): BurndownDay[] {
  const today = startOfDay(now);
  const lastDay = startOfDay(cycle.endDate);
  const closed = cycle.status === "completed" ? startOfDay(cycle.completedAt ?? cycle.endDate) : today;
  const leftOn = new Map(
    snapshots.map(({ date, remaining }) => {
      const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
      return [new Date(year, month - 1, day).getTime(), remaining] as const;
    }),
  );
  const last = [...leftOn].at(-1);
  if (cycle.status !== "completed") {
    leftOn.set(closed, cycle.stats.remaining);
  } else if (last && Math.abs(daysBetween(last[0], closed)) <= 1) {
    // The closing count, whose UTC date can be a day off. Further off, it is only
    // the last morning count of a cycle that closed before that count was kept.
    leftOn.delete(last[0]);
    leftOn.set(closed, last[1]);
  }

  const days: BurndownDay[] = [];
  const end = Math.max(lastDay, cycle.status === "draft" ? lastDay : closed);
  // A cycle can be started, or completed, before its first day.
  for (const day = new Date(Math.min(startOfDay(cycle.startDate), ...leftOn.keys())); day.getTime() <= end; day.setDate(day.getDate() + 1)) {
    const date = day.getTime();
    const isWeekend = day.getDay() === 0 || day.getDay() === 6;
    if (!isWeekend || date === closed) days.push({ date, left: date <= closed ? leftOn.get(date) : undefined });
  }

  const first = days.findIndex((d) => d.left !== undefined);
  const final = days.findLastIndex((d) => d.date <= lastDay);
  const from = days[first]?.left;
  if (from !== undefined && final > first) {
    for (let i = first; i <= final; i++) days[i]!.pace = (from * (final - i)) / (final - first);
  }
  return days;
}

/** What someone who has an issue does with it, by the Role they have it in. */
export const TO_DO: Record<Role, string> = { productLead: "to brief", designer: "to design", developer: "to build", qa: "to test" };

/** Who has these issues, most first; nobody comes last. `roles` says how many they have in each Role. */
export function holdersOf(issues: { crew: Crew }[]): { person: Person | null; count: number; roles: [Role, number][] }[] {
  const holders = new Map<string | undefined, { person: Person | null; count: number; roles: Map<Role, number> }>();
  for (const { crew } of issues) {
    const person = crew.slots.find((s) => s.role === crew.holder)?.person ?? null;
    const holder = holders.get(person?._id) ?? { person, count: 0, roles: new Map() };
    holder.count += 1;
    if (person && crew.holder) holder.roles.set(crew.holder, (holder.roles.get(crew.holder) ?? 0) + 1);
    holders.set(person?._id, holder);
  }
  return [...holders.values()]
    .map((h) => ({ ...h, roles: [...h.roles].sort((a, b) => b[1] - a[1]) }))
    .sort((a, b) => Number(!a.person) - Number(!b.person) || b.count - a.count || (a.person?.name ?? "").localeCompare(b.person?.name ?? ""));
}

const PARTS: Record<Role, string> = { productLead: "lead", designer: "design", developer: "dev", qa: "QA" };

/** "Nobody on design, dev or QA", or null when every Role is filled. */
export function missingRoles(crew: Crew): string | null {
  const parts = crew.slots.filter((s) => !s.person).map((s) => PARTS[s.role]);
  const last = parts.pop();
  return last ? `Nobody on ${parts.length ? `${parts.join(", ")} or ${last}` : last}` : null;
}
