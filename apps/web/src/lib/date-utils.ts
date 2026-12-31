import { daysBetween, shortDate } from "@kumo-toban/backend/convex/lib/dates";

export { daysBetween, shortDate, startOfDay } from "@kumo-toban/backend/convex/lib/dates";

/** "2026-02" as "Feb 2026". Anything else stays as it is. */
export function monthName(month: string): string {
  if (!/^\d{4}-\d{2}$/.test(month)) return month;
  return new Date(`${month}-01T00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function formatRelativeDate(timestamp: number, now = Date.now()): {
  text: string;
  overdue: boolean;
} {
  const days = daysBetween(now, timestamp);

  if (days < 0) {
    const absDays = Math.abs(days);
    if (absDays === 1) return { text: "Yesterday", overdue: true };
    if (absDays < 7) return { text: `${absDays}d ago`, overdue: true };
    return { text: `${Math.ceil(absDays / 7)}w ago`, overdue: true };
  }
  if (days === 0) return { text: "Today", overdue: false };
  if (days === 1) return { text: "Tomorrow", overdue: false };
  if (days < 7) return { text: `In ${days}d`, overdue: false };
  if (days < 30) return { text: `In ${Math.ceil(days / 7)}w`, overdue: false };
  return {
    text: new Date(timestamp).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    }),
    overdue: false,
  };
}

/** How long ago, in as little room as it takes: "now", "5m", "3h", "Fri", "Sep 14". */
export function shortTime(timestamp: number, now = Date.now()): string {
  const minutes = Math.floor((now - timestamp) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  const options = daysBetween(timestamp, now) < 7 ? ({ weekday: "short" } as const) : ({ month: "short", day: "numeric" } as const);
  return new Date(timestamp).toLocaleDateString("en-US", options);
}

/** "just now", "40 min ago", "2 hours ago", "3 days ago", then the date. */
export function timeAgo(timestamp: number, now = Date.now()): string {
  const minutes = Math.floor((now - timestamp) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = daysBetween(timestamp, now);
  return days < 7 ? `${days} ${days === 1 ? "day" : "days"} ago` : shortDate(timestamp, now);
}

/** How long something took: "Under an hour", "5 hours", "3.5 days", "12 days". */
export function roughTime(ms: number): string {
  const hours = ms / 3_600_000;
  if (hours < 1) return "Under an hour";
  if (hours < 23.5) return `${Math.round(hours)} ${Math.round(hours) === 1 ? "hour" : "hours"}`;
  const days = hours / 24 < 10 ? Math.round(hours / 2.4) / 10 : Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"}`;
}
