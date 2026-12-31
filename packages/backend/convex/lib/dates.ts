/** Days and dates in the reader's own time zone. No server imports: the web and the phone use them. */

/** Midnight at the start of that day, in the reader's own time zone. */
export function startOfDay(timestamp: number): number {
  return new Date(timestamp).setHours(0, 0, 0, 0);
}

/** How many calendar days `to` is after `from`. Rounded, because a day can have 23 or 25 hours. */
export function daysBetween(from: number, to: number): number {
  return Math.round((startOfDay(to) - startOfDay(from)) / 86_400_000);
}

/** "Sep 14", with the year when it is another one and over half a year away: in December, "Jan 8" is clear. */
export function shortDate(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp);
  const saysYear = date.getFullYear() !== new Date(now).getFullYear() && Math.abs(daysBetween(now, timestamp)) > 182;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: saysYear ? "numeric" : undefined });
}
