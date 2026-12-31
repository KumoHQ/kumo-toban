/** Run with: bun apps/web/src/lib/cycles.test.ts */
import assert from "node:assert/strict";
import type { Role } from "@kumo-toban/backend/convex/lib/roles";
import { crewOf, type IssueRoles } from "@/lib/crew";
import { burndown, cycleCounts, cycleDates, cycleTiming, holdersOf, missingRoles } from "@/lib/cycles";

const day = (month: number, date: number, year = 2026) => new Date(year, month - 1, date).getTime();
// Monday 21 September 2026, 3 pm.
const now = new Date(2026, 8, 21, 15).getTime();
const stats = { total: 34, completed: 18, started: 9, cancelled: 2, remaining: 14 };
const cycle = { status: "active" as const, startDate: day(9, 14), endDate: day(9, 25), stats };

assert.equal(cycleDates(cycle, now), "Sep 14 to 25");
assert.equal(cycleDates({ startDate: day(9, 28), endDate: day(10, 9) }, now), "Sep 28 to Oct 9");
assert.equal(cycleDates({ startDate: day(12, 28), endDate: day(1, 8, 2027) }, now), "Dec 28 to Jan 8", "a year that is near goes without saying");
assert.equal(cycleDates({ startDate: day(3, 3, 2025), endDate: day(3, 14, 2025) }, now), "Mar 3 to 14, 2025");

assert.equal(cycleTiming(cycle, now), "5 days left", "today and the last day both count");
assert.equal(cycleTiming({ ...cycle, endDate: day(9, 21) }, now), "last day");
assert.equal(cycleTiming({ ...cycle, endDate: day(9, 20) }, now), "ended 1 day ago");
assert.equal(cycleTiming({ ...cycle, status: "draft", startDate: day(9, 28) }, now), "starts in 7 days");
assert.equal(cycleTiming({ ...cycle, status: "draft", startDate: day(9, 22) }, now), "starts tomorrow");
assert.equal(cycleTiming({ ...cycle, status: "completed", completedAt: day(9, 24) }, now), "completed Sep 24");

assert.deepEqual(cycleCounts(cycle), { total: 32, done: 18, started: 9, open: 14, notStarted: 5 }, "cancelled issues are left out");

const snapshots = [
  { date: "2026-09-14", remaining: 32 },
  { date: "2026-09-15", remaining: 30 },
  { date: "2026-09-19", remaining: 18 }, // a Saturday
  { date: "2026-09-21", remaining: 16 },
];
const days = burndown(cycle, snapshots, now);
assert.deepEqual(days.map((d) => new Date(d.date).getDate()), [14, 15, 16, 17, 18, 21, 22, 23, 24, 25], "no weekends");
assert.deepEqual(
  days.map((d) => d.left),
  [32, 30, undefined, undefined, undefined, 14, undefined, undefined, undefined, undefined],
  "today is the count now, not the one its day began with; a missed day stays open",
);
assert.equal(days[0]!.pace, 32);
assert.equal(days[9]!.pace, 0, "nothing left on the last day");

const late = burndown({ ...cycle, endDate: day(9, 17) }, snapshots, now);
assert.deepEqual([late.at(-1)!.left, late.at(-1)!.pace], [14, undefined], "a cycle that runs over is drawn up to today");
assert.equal(late.find((d) => d.date === day(9, 17))!.pace, 0);
const joinedLate = burndown(cycle, snapshots.slice(1), now);
assert.deepEqual([joinedLate[0]!.pace, joinedLate[1]!.pace], [undefined, 30], "the pace starts at the first count");
const sunday = burndown(cycle, snapshots, new Date(2026, 8, 20, 9).getTime());
assert.equal(sunday.find((d) => d.date === day(9, 20))!.left, 14, "today is there on a weekend too");
const over = burndown(
  { ...cycle, status: "completed", completedAt: day(9, 24), stats: { ...stats, remaining: 0 } },
  [...snapshots, { date: "2026-09-25", remaining: 4 }], // already the 25th in UTC
  day(11, 1),
);
assert.deepEqual(
  [over.at(-1)!.date, over.findLast((d) => d.left !== undefined)],
  [day(9, 25), { date: day(9, 24), left: 4, pace: over.at(-2)!.pace }],
  "a completed one ends with what was left then: the unfinished issues have moved out since",
);
const closedOn = (at: number, counts: typeof snapshots) =>
  burndown({ ...cycle, status: "completed", completedAt: at }, counts, day(11, 1)).filter((d) => d.left !== undefined).map((d) => [new Date(d.date).getDate(), d.left]);
assert.deepEqual(
  closedOn(day(9, 24), [...snapshots.slice(0, 2), { date: "2026-09-23", remaining: 4 }]),
  [[14, 32], [15, 30], [24, 4]],
  "closed just after midnight, still the 23rd in UTC: the closing count is there once",
);
assert.deepEqual(closedOn(day(9, 24), snapshots.slice(0, 2)), [[14, 32], [15, 30]], "an old count is not passed off as the closing one");
const early = burndown(cycle, [], day(9, 10));
assert.deepEqual([early[0]!.date, early[0]!.left], [day(9, 10), 14], "started before its first day, today is there");

const issue = (statusRole: Role | undefined, roles: IssueRoles) => ({ crew: crewOf({ ...roles, statusRole }, new Map([["a", { _id: "a", name: "Ada" }], ["b", { _id: "b", name: "Bo" }]])) });
const holders = holdersOf([
  issue("developer", { developerId: "b" }),
  issue(undefined, { productLeadId: "a" }),
  issue("developer", { developerId: "a" }),
  issue("qa", { qaId: "a" }),
  issue("developer", { developerId: "a" }),
  issue(undefined, {}),
]);
assert.deepEqual(
  holders.map((h) => [h.person?.name, h.count, h.roles]),
  [["Ada", 3, [["developer", 2], ["qa", 1]]], ["Bo", 1, [["developer", 1]]], [undefined, 2, []]],
  "most first, nobody last however many it is",
);

assert.equal(missingRoles(issue("qa", { productLeadId: "a" }).crew), "Nobody on design, dev or QA");
assert.equal(missingRoles(issue("qa", { productLeadId: "a", developerId: "a", qaId: "b" }).crew), "Nobody on design");
assert.equal(missingRoles(issue("qa", { productLeadId: "a", designerId: "a", developerId: "a", qaId: "b" }).crew), null);

console.log("cycles: all passed");
