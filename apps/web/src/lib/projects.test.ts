/** Run with: bun apps/web/src/lib/projects.test.ts */
import assert from "node:assert/strict";
import { currentMilestone, type Milestone, milestonesInOrder, projectSpan, timelineMonths } from "@/lib/projects";

const day = (month: number, date: number, year = 2026) => new Date(year, month - 1, date).getTime();
const milestone = (name: string, completedCount: number, issueCount: number, targetDate?: number): Milestone => ({
  _id: name, name, completedCount, issueCount, targetDate,
});

const later = milestone("later", 0, 2, day(10, 9));
const undatedA = milestone("undated a", 0, 1);
const undatedB = milestone("undated b", 0, 1);
const done = milestone("done", 8, 8, day(9, 11));
const empty = milestone("empty", 0, 0, day(9, 20));
assert.deepEqual(
  milestonesInOrder([undatedA, later, undatedB, done]).map((m) => m.name),
  ["done", "later", "undated a", "undated b"],
  "by date, undated ones last and in their own order",
);
assert.equal(currentMilestone([later, done, empty])?.name, "later", "a finished one is passed, an empty one skipped");
assert.equal(currentMilestone([done, empty])?.name, "empty", "unless nothing else is left");
assert.equal(currentMilestone([done]), undefined);

const now = new Date(2026, 8, 21, 15).getTime();
const names = (months: number[]) => months.map((m) => new Date(m).toLocaleDateString("en-US", { month: "short" }));
const span = timelineMonths([{ startDate: day(8, 10), targetDate: day(10, 16), milestones: [{ targetDate: day(12, 2) }] }], now);
assert.deepEqual(names(span.months), ["Aug", "Sep", "Oct", "Nov", "Dec"], "whole months, milestones included");
assert.equal(span.end, day(1, 1, 2027));
assert.deepEqual(names(timelineMonths([], now).months), ["Sep", "Oct", "Nov", "Dec", "Jan"], "five from today with no dates at all");
assert.equal(timelineMonths([{ startDate: day(1, 1, 2025), milestones: [] }], now).months.length, 21, "today is always on it");

assert.deepEqual(projectSpan({ startDate: day(8, 10), targetDate: day(10, 16) }), { start: day(8, 10), end: day(10, 17) }, "the last day counts");
assert.deepEqual(projectSpan({ targetDate: day(10, 16) }), { start: day(10, 16), end: day(10, 17) });
assert.equal(projectSpan({}), null);
assert.deepEqual(projectSpan({ startDate: day(10, 16), targetDate: day(8, 10) }), { start: day(10, 16), end: day(10, 17) }, "never backwards");

console.log("projects: all passed");
