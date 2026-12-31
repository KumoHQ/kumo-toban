import assert from "node:assert/strict";
import { applyIssueFilters, EMPTY_ISSUE_FILTERS, NO_PROJECT, parseIssueFilters } from "@/components/issues/issue-filter-utils";

const NOW = new Date("2026-06-17T12:00:00Z").getTime();

const issues = [
  { _id: "a", status: "Backlog", priority: "high", type: "bug", developerId: "u1", labelIds: ["l1"], title: "Login crash", identifier: "DEV-1", dueDate: NOW - 86400000 },
  { _id: "b", status: "In Progress", priority: "low", type: "task", qaId: "u2", labelIds: [], title: "Polish", identifier: "DEV-2", dueDate: undefined },
  { _id: "c", status: "Done", priority: "high", type: "task", productLeadId: "u1", labelIds: ["l2"], title: "Ship it", identifier: "DEV-3", dueDate: undefined },
  { _id: "d", status: "In Review", priority: "medium", type: "story", qaId: "u3", labelIds: [], title: "Refactor", identifier: "DEV-4", dueDate: NOW + 3600000 }, // due later today
];

const F = (over: Partial<typeof EMPTY_ISSUE_FILTERS>) => ({ ...EMPTY_ISSUE_FILTERS, ...over });

assert.equal(applyIssueFilters(issues, EMPTY_ISSUE_FILTERS, "", NOW).length, 4);
assert.deepEqual(applyIssueFilters(issues, F({ status: ["Done"] }), "", NOW).map((i) => i._id), ["c"]);
assert.deepEqual(applyIssueFilters(issues, F({ priority: ["high"] }), "", NOW).map((i) => i._id), ["a", "c"]);
assert.deepEqual(applyIssueFilters(issues, F({ assigneeId: ["u1"] }), "", NOW).map((i) => i._id), ["a", "c"]);
assert.deepEqual(applyIssueFilters(issues, F({ labelId: ["l1"] }), "", NOW).map((i) => i._id), ["a"]);
assert.deepEqual(applyIssueFilters(issues, F({ type: ["bug"] }), "", NOW).map((i) => i._id), ["a"]);
assert.deepEqual(applyIssueFilters(issues, F({ dueDate: ["overdue"] }), "", NOW).map((i) => i._id), ["a"]);
assert.deepEqual(applyIssueFilters(issues, F({ dueDate: ["no_date"] }), "", NOW).map((i) => i._id), ["b", "c"]);
// now-relative buckets (the reason `now` is injectable): today excludes the overdue "a"; week/month have no lower bound so include it
assert.deepEqual(applyIssueFilters(issues, F({ dueDate: ["today"] }), "", NOW).map((i) => i._id), ["d"]);
assert.deepEqual(applyIssueFilters(issues, F({ dueDate: ["this_week"] }), "", NOW).map((i) => i._id), ["a", "d"]);
assert.deepEqual(applyIssueFilters(issues, F({ dueDate: ["this_month"] }), "", NOW).map((i) => i._id), ["a", "d"]);
assert.deepEqual(applyIssueFilters(issues, EMPTY_ISSUE_FILTERS, "login", NOW).map((i) => i._id), ["a"]);

// Project: a team's work for one module, or what isn't in any project yet.
const inProjects = [{ _id: "p1", projectId: "orders" }, { _id: "p2", projectId: "accounts" }, { _id: "p3" }];
assert.deepEqual(applyIssueFilters(inProjects, F({ projectId: ["orders"] }), "", NOW).map((i) => i._id), ["p1"]);
assert.deepEqual(applyIssueFilters(inProjects, F({ projectId: ["orders", NO_PROJECT] }), "", NOW).map((i) => i._id), ["p1", "p3"]);
assert.deepEqual(parseIssueFilters(new URLSearchParams("projectId=orders&projectId=accounts")).projectId, ["orders", "accounts"]);

// Tagged in last comment: who each card is waiting on.
const tagged = [{ _id: "m1", lastCommentMentionIds: ["u1", "u2"] }, { _id: "m2", lastCommentMentionIds: [] }, { _id: "m3" }];
assert.deepEqual(applyIssueFilters(tagged, F({ mentionedId: ["u2"] }), "", NOW).map((i) => i._id), ["m1"]);
assert.deepEqual(applyIssueFilters(tagged, F({ mentionedId: ["u9"] }), "", NOW).map((i) => i._id), []);
assert.deepEqual(parseIssueFilters(new URLSearchParams("mentionedId=u1")).mentionedId, ["u1"]);

// Workspace and team: only the dashboard, which shows every workspace, has them.
const everywhere = [{ _id: "w1", workspaceId: "acme", teamId: "web" }, { _id: "w2", workspaceId: "acme", teamId: "app" }, { _id: "w3", workspaceId: "other", teamId: "ops" }];
assert.deepEqual(applyIssueFilters(everywhere, { ...EMPTY_ISSUE_FILTERS, workspaceId: ["acme"] }, "", NOW).map((i) => i._id), ["w1", "w2"]);
assert.deepEqual(applyIssueFilters(everywhere, { ...EMPTY_ISSUE_FILTERS, workspaceId: ["acme"], teamId: ["app", "ops"] }, "", NOW).map((i) => i._id), ["w2"]);

console.log("issue-filter-utils: all assertions passed");
