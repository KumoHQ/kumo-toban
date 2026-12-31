/** Run with: bun apps/web/src/lib/my-issues.test.ts */
import assert from "node:assert/strict";
import type { Role } from "@kumo-toban/backend/convex/lib/roles";
import { crewOf, type IssueRoles } from "@/lib/crew";
import { formatRelativeDate, shortTime } from "@/lib/date-utils";
import { daysAhead, turnOf } from "@/lib/my-issues";

const turn = (roles: IssueRoles, statusRole?: Role, statusType: "unstarted" | "started" | "completed" = "started") =>
  turnOf({ crew: crewOf({ ...roles, statusRole }, new Map()), statusRole, statusType }, "me");

const dev = { productLeadId: "lead", designerId: "des", developerId: "me", qaId: "qa" };
assert.equal(turn(dev, "developer"), "now");
assert.equal(turn(dev, "designer"), "coming");
assert.equal(turn(dev, "productLead", "unstarted"), "coming");
assert.equal(turn(dev, "qa"), "passed");
assert.equal(turn(dev, undefined, "unstarted"), "nobody", "a backlog state names no Role");
assert.equal(turn(dev, "developer", "completed"), "finished");
assert.equal(turn({ developerId: "me" }, "qa"), "nobody", "no tester and no lead to stand in");
assert.equal(turn({ productLeadId: "me", developerId: "dev" }, "designer"), "now", "the lead stands in for the designer");
assert.equal(turn({ productLeadId: "lead", developerId: "me" }, "qa"), "passed", "the lead has it, but testing comes after me");
assert.equal(turn({ productLeadId: "me", developerId: "dev", qaId: "me" }, "developer"), "coming", "lead before, tester after");
assert.equal(turn({ assigneeId: "me" }, "productLead"), "now", "the old single assignee is the lead");

// Wednesday 30 December 2026, 2 pm local time.
const now = new Date(2026, 11, 30, 14).getTime();
const at = (day: number, hour = 0) => new Date(2026, 11, day, hour).getTime();
const dates = (days: { date: number }[]) => days.map((d) => new Date(d.date).getDate());
const issue = (dueDate?: number) => ({ dueDate });

assert.deepEqual(dates(daysAhead([], [], now)), [30, 31, 1, 4, 5], "an empty weekend is skipped");
assert.deepEqual(dates(daysAhead([issue(at(33, 9))], [], now)), [30, 31, 1, 2, 4], "a Saturday with work on it is not");
const week = daysAhead([issue(at(30)), issue(at(30, 23)), issue(at(29)), issue()], [{ name: "Sprint 1", endDate: at(31, 18) }], now);
assert.deepEqual(week.map((d) => d.issues.length), [2, 0, 0, 0, 0], "overdue and undated issues are not in it");
assert.deepEqual(week.map((d) => d.cycles), [[], ["Sprint 1"], [], [], []]);

// A date picked in the calendar is midnight, so it must still read "Today" in the afternoon.
assert.deepEqual(formatRelativeDate(at(30), now), { text: "Today", overdue: false });
assert.deepEqual(formatRelativeDate(at(29, 23), now), { text: "Yesterday", overdue: true });
assert.equal(formatRelativeDate(at(31), now).text, "Tomorrow");

assert.equal(shortTime(now - 20_000, now), "now");
assert.equal(shortTime(now - 5 * 60_000, now), "5m");
assert.equal(shortTime(now - 3 * 3_600_000, now), "3h");
assert.equal(shortTime(at(28), now), "Mon");
assert.equal(shortTime(at(20), now), "Dec 20");
assert.equal(shortTime(at(23, 15), now), "Dec 23", "last week's Wednesday is not this one");

console.log("my-issues: passed");
