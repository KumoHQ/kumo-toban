import { shortDate, startOfDay } from "@kumo-toban/backend/convex/lib/dates";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

export { shortDate, startOfDay } from "@kumo-toban/backend/convex/lib/dates";

/** The current time, refreshed each minute and when the app comes back, so shown times keep ageing. */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    const foreground = AppState.addEventListener("change", (state) => state === "active" && setNow(Date.now()));
    return () => {
      clearInterval(tick);
      foreground.remove();
    };
  }, []);
  return now;
}

/** A due day as a row says it: "Today", else "Sep 23". */
export const dueText = (dueDate: number, now: number) => (startOfDay(dueDate) === startOfDay(now) ? "Today" : shortDate(dueDate, now));

/** Past its due day. Only while the issue is open: a finished one is never late. */
export const isOverdue = (dueDate: number | undefined, now: number) => dueDate !== undefined && startOfDay(dueDate) < startOfDay(now);

/** Compact time for a row: "now", "5m", "2h", "3d", then a short date (with the year if it isn't this one). */
export function relativeTime(time: number, now = Date.now()) {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return shortDate(time, now);
}

/** The due-date menu's quick picks. "Next Monday" is the first Monday after today, so a week ahead on a Monday. */
export function dueDateChoices(now: number) {
  const inDays = (days: number) => {
    const date = new Date(startOfDay(now));
    date.setDate(date.getDate() + days);
    return date.getTime();
  };
  return [
    { title: "Today", time: inDays(0) },
    { title: "Tomorrow", time: inDays(1) },
    { title: "Next Monday", time: inDays((8 - new Date(now).getDay()) % 7 || 7) },
    { title: "In a week", time: inDays(7) },
  ];
}
