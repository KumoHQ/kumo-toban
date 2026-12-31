/** Run with: bun apps/web/src/lib/dashboard.test.ts */
import assert from "node:assert/strict";
import { dashboardChoices, matchesDashboardIssue } from "@/lib/dashboard";

const issue = {
  identifier: "ENG-1",
  title: "Fix authentication redirect bug",
  description: "<p>OAuth <strong>callback</strong> fails</p>",
  workspace: { name: "Northwind" },
  team: { name: "Engineering" },
  project: { name: "Billing Revamp" },
};

// empty / whitespace query matches everything
assert.equal(matchesDashboardIssue(issue, ""), true);
assert.equal(matchesDashboardIssue(issue, "   "), true);

// identifier (case-insensitive)
assert.equal(matchesDashboardIssue(issue, "ENG-1"), true);
assert.equal(matchesDashboardIssue(issue, "eng-1"), true);

// title substring
assert.equal(matchesDashboardIssue(issue, "authentication"), true);

// description after HTML strip; tag names NOT matched
assert.equal(matchesDashboardIssue(issue, "callback"), true);
assert.equal(matchesDashboardIssue(issue, "strong"), false);
assert.equal(matchesDashboardIssue(issue, "<p>"), false);

// client (workspace) name
assert.equal(matchesDashboardIssue(issue, "Northwind"), true);
assert.equal(matchesDashboardIssue(issue, "north"), true);

// team name
assert.equal(matchesDashboardIssue(issue, "engineering"), true);

// project name
assert.equal(matchesDashboardIssue(issue, "billing"), true);

// non-match
assert.equal(matchesDashboardIssue(issue, "zzzznope"), false);

// missing nested fields handled (no throw)
assert.equal(matchesDashboardIssue({ title: "only title" }, "only"), true);
assert.equal(matchesDashboardIssue({ identifier: "X-1", workspace: null, team: null, project: null }, "x-1"), true);
assert.equal(matchesDashboardIssue({ title: "t", workspace: undefined }, "kumo"), false);
assert.equal(matchesDashboardIssue({}, "anything"), false);

// Two workspaces may each have a "Website" team, so the workspace is part of the name.
const [north, south] = [{ _id: "w1", name: "North" }, { _id: "w2", name: "South" }];
const choices = dashboardChoices([
  { workspace: south, team: { _id: "t2", name: "Website" }, milestone: null },
  { workspace: north, team: { _id: "t1", name: "Website" }, milestone: { _id: "m1", name: "Launch" } },
  { workspace: north, team: { _id: "t0", name: "App" }, milestone: { _id: "m1", name: "Launch" } },
]);
assert.deepEqual(choices.workspaces, [north, south]);
assert.deepEqual(choices.teams.map((t) => t.name), ["North · App", "North · Website", "South · Website"]);
assert.deepEqual(choices.milestones, [{ _id: "m1", name: "Launch", projectName: "North" }]);

console.log("dashboard: passed");
