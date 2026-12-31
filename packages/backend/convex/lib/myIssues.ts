import { ROLE_FIELDS, type Role } from "./roles";
import type { WorkflowStateType } from "./statusMark";
import type { Crew } from "./crew";
import { startOfDay } from "./dates";

/** Where one of my issues stands with me. The list shows them in this order. */
export type Turn = "now" | "coming" | "passed" | "nobody" | "finished";

export const TURNS: Record<Turn, { label: string; hint?: string }> = {
  now: { label: "With you now", hint: "Your move" },
  coming: { label: "Coming to you", hint: "Someone else has these first" },
  passed: { label: "Passed on", hint: "You may get these back" },
  nobody: { label: "With nobody", hint: "Not started, or nobody is picked for this stage" },
  finished: { label: "Finished" },
};

const order = (role: Role) => ROLE_FIELDS.findIndex(([r]) => r === role);

/** `stage` is the Role the issue's state names; `me` is one of the people in `crew`. */
export function turnOf(
  { crew, statusType, statusRole: stage }: { crew: Crew; statusType?: WorkflowStateType; statusRole?: Role },
  me: string,
): Turn {
  if (statusType === "completed" || statusType === "cancelled") return "finished";
  if (!crew.holder || !stage) return "nobody";
  const mine = crew.slots.filter((s) => s.person?._id === me).map((s) => s.role);
  if (mine.includes(crew.holder)) return "now";
  // The stage, not the holder: a lead who stands in for a missing designer has it at the design stage.
  return mine.some((role) => order(role) > order(stage)) ? "coming" : "passed";
}

export type Day<I> = { date: number; issues: I[]; cycles: string[] };

/**
 * Today and the days after it, `count` in all, with what is due and which Cycles
 * end. A Saturday or Sunday is left out unless it is today or has something on it.
 */
export function daysAhead<I extends { dueDate?: number }>(
  issues: I[],
  cycles: { name: string; endDate: number }[],
  now: number,
  count = 5,
): Day<I>[] {
  const today = startOfDay(now);
  const days: Day<I>[] = [];
  for (let offset = 0; days.length < count; offset++) {
    const date = new Date(today);
    date.setDate(date.getDate() + offset);
    const day = {
      date: date.getTime(),
      issues: issues.filter((i) => i.dueDate !== undefined && startOfDay(i.dueDate) === date.getTime()),
      cycles: cycles.filter((c) => startOfDay(c.endDate) === date.getTime()).map((c) => c.name),
    };
    const isWeekend = date.getDay() === 0 || date.getDay() === 6;
    if (offset === 0 || !isWeekend || day.issues.length > 0 || day.cycles.length > 0) days.push(day);
  }
  return days;
}
