/** Run: bun apps/web/src/lib/activity.test.ts */
import assert from "node:assert/strict";
import { type Activity, changesOf, feedOf } from "@/lib/activity";
import { roughTime, timeAgo } from "@/lib/date-utils";

const mobile = [
  { name: "Backlog", type: "unstarted" },
  { name: "Todo", type: "unstarted", role: "productLead" },
  { name: "In design", type: "started", role: "designer" },
  { name: "In progress", type: "started", role: "developer" },
  { name: "In QA", type: "started", role: "qa" },
  { name: "Done", type: "completed" },
] as const;
const statesByTeam = new Map([
  ["Mobile", [...mobile]],
  ["Web", [{ name: "Doing", type: "started" as const, role: "developer" as const }]],
]);
const people = { productLeadId: "Mara", designerId: "Tomas", developerId: "Ines", qaId: "Noor" };

let clock = 0;
const by = (actor: string | null, activity: Partial<Activity>): Activity => {
  clock += 10;
  return { _id: `a${clock}`, _creationTime: clock, type: "updated", actor: actor ? { name: actor } : null, ...activity };
};
const status = (actor: string, oldValue: string | undefined, newValue: string) => by(actor, { field: "status", oldValue, newValue });
const lines = (activities: Activity[], names: Parameters<typeof changesOf>[0]["people"] = people) =>
  changesOf({ activities, people: names, team: "Mobile", statesByTeam }).map((c) => `${c.actor} ${c.text}`);

// A change of state says who got the issue, when that is someone else than before.
assert.deepEqual(
  lines([
    by("Mara", { type: "created" }),
    status("Mara", "Backlog", "Todo"),
    status("Mara", "Todo", "In design"),
    by("Tomas", { type: "commented" }),
    status("Tomas", "In design", "In progress"),
    status("Ines", "In progress", "In QA"),
    status("Noor", "In QA", "Done"),
  ]),
  [
    "Mara created this issue",
    "Mara took this (Todo)",
    "Mara handed this to Tomas (In design)",
    "Tomas handed this to Ines (In progress)",
    "Ines handed this to Noor (In QA)",
    "Noor moved this from In QA to Done",
  ],
);
assert.deepEqual(
  lines([status("Mara", "Todo", "In design")], { productLeadId: "Mara" }),
  ["Mara moved this from Todo to In design"],
  "nobody designs, so the lead still has it",
);
assert.deepEqual(lines([status("Mara", "Todo", "Building")]), ["Mara moved this from Todo to Building"], "a state that was removed");

// Who had a Role then, not who has it today.
assert.deepEqual(
  lines([
    status("Tomas", "In design", "In progress"),
    by("Mara", { field: "developer", oldValue: "Kenji", newValue: "Ines" }),
    status("Noor", "In QA", "In progress"),
  ]),
  ["Tomas handed this to Kenji (In progress)", "Mara changed the developer from Kenji to Ines", "Noor handed this to Ines (In progress)"],
);

// Before a Team move the states are the other Team's.
assert.deepEqual(
  lines([
    status("Mara", "Inbox", "Doing"),
    by("Mara", { type: "moved", oldValue: "Web · Doing", newValue: "Mobile · Todo" }),
    by("Mara", { type: "moved", oldValue: "Mobile", newValue: "Mobile 2" }),
  ]).slice(0, 2),
  ["Mara handed this to Ines (Doing)", "Mara moved this from Web (Doing) to Mobile (Todo)"],
);

assert.equal(
  changesOf({
    activities: [status("Mara", "Inbox", "Doing"), by("Mara", { type: "moved", oldValue: "Mobile · Doing", newValue: "Mobile · Todo", fromTeamId: "Web" })],
    people, team: "Mobile", statesByTeam,
  })[0]?.text,
  "handed this to Ines (Doing)", "the Team's id goes before its name",
);

// Fields: set, changed and removed.
const due = String(new Date(new Date().getFullYear(), 8, 25).getTime());
assert.deepEqual(
  lines([
    by("Ines", { field: "priority", oldValue: "none", newValue: "urgent" }),
    by("Ines", { field: "priority", oldValue: "urgent", newValue: "high" }),
    by("Ines", { field: "dueDate", newValue: due }),
    by("Ines", { field: "dueDate", oldValue: due }),
    by("Ines", { field: "QA", oldValue: "Noor" }),
    by("Ines", { field: "description", oldValue: "<p>a</p>", newValue: "<p>b</p>" }),
    by("Ines", { field: "parent issue", newValue: "MOB-1" }),
    by("Ines", { type: "relation_added" }),
    by(null, {}),
  ]),
  [
    "Ines set the priority to Urgent",
    "Ines changed the priority from Urgent to High",
    "Ines set the due date to Sep 25",
    "Ines removed the due date (Sep 25)",
    "Ines removed QA (Noor)",
    "Ines changed the description",
    "Ines set the parent issue to MOB-1",
    "Ines linked another issue",
    "Someone changed this issue",
  ],
);

// One feed: comments split the changes, and the same edit made again is one line, at its last time.
const change = (at: number, text: string, actor = "Ines") => ({ id: `c${at}`, at, actor, text, kind: "field" as const });
const feed = feedOf(
  [{ _creationTime: 50, body: "second" }, { _creationTime: 25, body: "first" }],
  [change(10, "x"), change(20, "x"), change(30, "x"), change(40, "x", "Noor"), change(60, "y")],
);
assert.deepEqual(
  feed.map((e) => e.comment?.body ?? e.changes?.map((c) => c.at)),
  [[20], "first", [30, 40], "second", [60]],
);
assert.deepEqual(feedOf([], []), []);

const now = new Date(2026, 8, 18, 12).getTime();
const ago = (minutes: number) => timeAgo(now - minutes * 60_000, now);
assert.deepEqual([0, 40, 60, 23 * 60, 25 * 60, 6 * 24 * 60, 8 * 24 * 60].map(ago), [
  "just now", "40 min ago", "1 hour ago", "23 hours ago", "1 day ago", "6 days ago", "Sep 10",
]);
// How long something took.
const HOUR = 3_600_000;
assert.deepEqual([0.2, 1, 5.4, 23.6, 24, 84, 24 * 12.3].map((h) => roughTime(h * HOUR)), ["Under an hour", "1 hour", "5 hours", "1 day", "1 day", "3.5 days", "12 days"]);

console.log("activity: passed");
