/** Run: bun apps/web/src/lib/new-issue.test.ts */
import assert from "node:assert/strict";
import { copyOf, firstThere, isRoleNeeded, startingState } from "@/lib/new-issue";

const teams = [{ _id: "mobile" }, { _id: "web" }];
assert.equal(firstThere(teams, undefined, "web", "mobile")?._id, "web");
assert.equal(firstThere(teams, "gone", "web")?._id, "web", "a team that isn't there is passed over");
assert.equal(firstThere(teams, null)?._id, "mobile");
assert.equal(firstThere(undefined, "web"), undefined, "still loading");

const states = [{ name: "Backlog" }, { name: "To do", isDefault: true }, { name: "In dev" }];
assert.equal(startingState(states, "In dev")?.name, "In dev");
assert.equal(startingState(states, "Triage")?.name, "To do", "the status of another team doesn't carry over");
assert.equal(startingState(states)?.name, "To do");
assert.equal(startingState([{ name: "Only" }])?.name, "Only");

const flow = [{}, { role: "productLead" }, { role: "developer" }] as const;
assert.equal(isRoleNeeded([...flow], "developer"), true);
assert.equal(isRoleNeeded([...flow], "designer"), false);
assert.equal(isRoleNeeded([{ role: "developer" }], "productLead"), true, "the lead has it when nobody else does");
assert.equal(isRoleNeeded([{}, {}], "designer"), true, "no state names a role yet");
assert.equal(isRoleNeeded(undefined, "designer"), true);

const original = {
  _id: "i1", title: "Old title", status: "Done", dueDate: 5, startDate: 1, teamId: "web", type: "bug", priority: "high",
  projectId: "p1", milestoneId: "m1", cycleId: "c1", qaId: "u1", labels: [{ _id: "l1", name: "Sync" }],
};
assert.deepEqual(JSON.parse(JSON.stringify(copyOf(original as never))), {
  teamId: "web", type: "bug", priority: "high", projectId: "p1", milestoneId: "m1", cycleId: "c1", qaId: "u1", labelIds: ["l1"],
}, "its milestone comes along; its title, status and dates don't");

console.log("new-issue: passed");
