// Date column representation for the timeline grid
export type DateColumn = {
  date: Date;
  label: string; // "Mon 24" or "Mar 24-28"
  groupLabel: string; // "Week 13" or "March"
  isToday: boolean;
  isWeekend: boolean;
  width: number; // px
};

// Issue bar position data
export type BarPosition = {
  startCol: number | null;
  endCol: number | null;
  barType: "range" | "marker" | "none";
};

const DAY_WIDTH = 70;
const WEEK_WIDTH = 100;

/**
 * Get the Monday of the week containing a date
 */
export function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday = 1
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Get ISO week number for a date
 */
function getWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

/**
 * Format a date as "Mon 24" for week view
 */
function formatDayLabel(date: Date): string {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return `${days[date.getDay()]} ${date.getDate()}`;
}

/**
 * Format a week range as "Mar 24-28" for month view
 */
function formatWeekRange(monday: Date): string {
  const friday = new Date(monday);
  friday.setDate(friday.getDate() + 4);

  const monthShort = monday.toLocaleDateString("en-US", { month: "short" });
  const fridayMonth = friday.toLocaleDateString("en-US", { month: "short" });

  if (monthShort === fridayMonth) {
    return `${monthShort} ${monday.getDate()}-${friday.getDate()}`;
  }
  return `${monthShort} ${monday.getDate()}-${fridayMonth} ${friday.getDate()}`;
}

/**
 * Compute visible date columns for a given start date and view mode
 */
export function computeColumns(
  viewStart: Date,
  viewMode: "week" | "month"
): DateColumn[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (viewMode === "week") {
    // 14 days (2 weeks), daily columns
    const columns: DateColumn[] = [];
    const monday = getWeekStart(viewStart);

    for (let i = 0; i < 14; i++) {
      const date = new Date(monday);
      date.setDate(date.getDate() + i);

      const isWeekend = date.getDay() === 0 || date.getDay() === 6;
      const isToday =
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate();

      columns.push({
        date,
        label: formatDayLabel(date),
        groupLabel: `Week ${getWeekNumber(date)}`,
        isToday,
        isWeekend,
        width: DAY_WIDTH,
      });
    }
    return columns;
  }

  // Month view: ~10 weeks, weekly columns
  const columns: DateColumn[] = [];
  const startMonday = getWeekStart(viewStart);

  for (let i = 0; i < 10; i++) {
    const monday = new Date(startMonday);
    monday.setDate(monday.getDate() + i * 7);

    const sunday = new Date(monday);
    sunday.setDate(sunday.getDate() + 6);

    // isToday if today falls within this week
    const isToday = today >= monday && today <= sunday;

    columns.push({
      date: monday,
      label: formatWeekRange(monday),
      groupLabel: monday.toLocaleDateString("en-US", { month: "long" }),
      isToday,
      isWeekend: false,
      width: WEEK_WIDTH,
    });
  }
  return columns;
}

/**
 * Compute bar position (start column, end column) for an issue
 */
export function computeBarPosition(
  issue: { startDate?: number; dueDate?: number },
  columns: DateColumn[],
  viewMode: "week" | "month"
): BarPosition {
  const hasStart = issue.startDate !== undefined;
  const hasEnd = issue.dueDate !== undefined;

  if (!hasStart && !hasEnd) {
    return { startCol: null, endCol: null, barType: "none" };
  }

  // Single date — marker
  if ((hasStart && !hasEnd) || (!hasStart && hasEnd)) {
    const timestamp = (hasStart ? issue.startDate : issue.dueDate)!;
    const date = new Date(timestamp);
    date.setHours(0, 0, 0, 0);

    const colIndex = findColumnIndex(date, columns, viewMode);
    return { startCol: colIndex, endCol: colIndex, barType: "marker" };
  }

  // Range — Gantt bar
  const startDate = new Date(issue.startDate!);
  startDate.setHours(0, 0, 0, 0);
  const endDate = new Date(issue.dueDate!);
  endDate.setHours(0, 0, 0, 0);

  const startColIndex = findColumnIndex(startDate, columns, viewMode);
  const endColIndex = findColumnIndex(endDate, columns, viewMode);

  return { startCol: startColIndex, endCol: endColIndex, barType: "range" };
}

/**
 * Find column index for a date. Returns fractional index for precise positioning.
 * Returns null if completely outside the visible range.
 */
function findColumnIndex(
  date: Date,
  columns: DateColumn[],
  viewMode: "week" | "month"
): number | null {
  if (columns.length === 0) return null;

  const firstDate = columns[0].date;

  if (viewMode === "week") {
    // Day-level precision
    const diffMs = date.getTime() - firstDate.getTime();
    const diffDays = diffMs / (1000 * 60 * 60 * 24);

    // Allow bars that extend slightly beyond visible range (clamped)
    if (diffDays < -1) return null;
    if (diffDays > 14) return null;

    return Math.max(0, Math.min(13, diffDays));
  }

  // Month view — week-level precision
  const diffMs = date.getTime() - firstDate.getTime();
  const diffWeeks = diffMs / (1000 * 60 * 60 * 24 * 7);

  if (diffWeeks < -1) return null;
  if (diffWeeks > 10) return null;

  return Math.max(0, Math.min(9, diffWeeks));
}

/**
 * Format date range for toolbar label
 */
export function formatDateRange(start: Date, end: Date): string {
  const startStr = start.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const endStr = end.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${startStr} — ${endStr}`;
}

/**
 * Get the status type color mapping for timeline bars
 */
export function getStatusColors(statusType: string): {
  bg: string;
  border: string;
  text: string;
} {
  switch (statusType) {
    case "started":
      return { bg: "bg-[var(--lozenge-inprogress-bg)]", border: "border-[var(--information)]", text: "text-[var(--information)]" };
    case "completed":
      return { bg: "bg-[var(--lozenge-success-bg)]", border: "border-[var(--success)]", text: "text-[var(--success)]" };
    case "cancelled":
      return { bg: "bg-[var(--lozenge-removed-bg)]", border: "border-[var(--destructive)]", text: "text-[var(--destructive)]" };
    case "unstarted":
    default:
      return { bg: "bg-muted", border: "border-border", text: "text-muted-foreground" };
  }
}
