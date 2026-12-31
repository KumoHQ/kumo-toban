/** Run: bun apps/web/src/lib/handoff.test.ts */
import assert from "node:assert/strict";
import { crewOf, handedTo, holderIn } from "@/lib/crew";
import { dayNumber, handoffSteps, nextHandoff, previousHandoff } from "@/lib/handoff";

const dev = [
  { name: "Backlog", type: "unstarted", position: 0 },
  { name: "Todo", type: "unstarted", position: 1, role: "productLead" },
  { name: "In Dev", type: "started", position: 2, role: "developer" },
  { name: "In Review", type: "started", position: 3, role: "developer" },
  { name: "Testing", type: "started", position: 4, role: "qa" },
  { name: "Canceled", type: "cancelled", position: 5, role: "productLead" },
  { name: "Done", type: "completed", position: 6 },
] as const;
const design = [{ name: "In Design", type: "started", position: 0, role: "designer" }] as const;
const statesByTeam = new Map([["Dev", [...dev]], ["Design", [...design]]]);
const people = { productLeadId: "lead", designerId: "design", developerId: "dev", qaId: "qa" };
const status = (at: number, oldValue: string, newValue: string) => ({ _creationTime: at, type: "updated", field: "status", oldValue, newValue });
const steps = (now: string, activities: Parameters<typeof handoffSteps>[0]["activities"], roles: object = people) =>
  handoffSteps({ issue: { ...roles, _creationTime: 1, status: now }, team: "Dev", statesByTeam, activities }).map((s) => [s.role, s.stage, s.at]);

// The next handoff skips a state the same Role has, and ends in the state that completes it.
assert.equal(nextHandoff([...dev], "Backlog")?.name, "Todo");
assert.equal(nextHandoff([...dev], "In Dev")?.name, "Testing");
assert.equal(nextHandoff([...dev], "Testing")?.name, "Done");
assert.equal(nextHandoff([...dev], "Done"), null);
assert.equal(nextHandoff([...dev], "Gone"), null, "a state that was renamed or removed");

// Handing back skips a state the same Role has, one nobody has, and one that ends the work.
assert.equal(previousHandoff([...dev], "Testing")?.name, "In Review");
assert.equal(previousHandoff([...dev], "In Review")?.name, "Todo");
assert.equal(previousHandoff([...dev], "Todo"), null, "Backlog is nobody's");
assert.equal(previousHandoff([...dev], "Done")?.name, "Testing", "a finished issue goes back to the last one who had it");
assert.equal(previousHandoff([...dev], "Gone"), null);

// Lead, then dev across two states, back from testing: dev has had it since coming back.
const path = [status(10, "Todo", "In Dev"), { _creationTime: 15, type: "commented" }, status(20, "In Dev", "In Review"), status(30, "In Review", "Testing"), status(40, "Testing", "In Dev")];
assert.deepEqual(steps("In Review", path.slice(0, 3)), [
  ["productLead", "past", 10], ["designer", "waiting", undefined], ["developer", "now", 10], ["qa", "next", undefined],
]);
assert.deepEqual(steps("In Dev", path), [
  ["productLead", "past", 10], ["designer", "waiting", undefined], ["developer", "now", 40], ["qa", "next", undefined],
]);

// Never moved: they have had it since it was created. Nobody in a Role: the lead has it.
assert.deepEqual(steps("In Dev", [])[2], ["developer", "now", 1]);
assert.deepEqual(steps("Testing", [status(5, "In Dev", "Testing")], { ...people, qaId: undefined })[0], ["productLead", "now", 5]);

// Done: nobody has it, and each Role shows when it passed it on.
assert.deepEqual(steps("Done", [status(10, "In Dev", "Testing"), status(20, "Testing", "Done")]), [
  ["productLead", "waiting", undefined], ["designer", "waiting", undefined], ["developer", "past", 10], ["qa", "past", 20],
]);

// Across a Team move. One issue's move logs only the Teams, a bulk move the status too.
const designed = ["designer", "past", 20];
assert.deepEqual(steps("In Dev", [status(10, "Inbox", "In Design"), { _creationTime: 20, type: "moved", oldValue: "Design", newValue: "Dev" }])[1], designed);
assert.deepEqual(steps("In Dev", [{ _creationTime: 20, type: "moved", oldValue: "Design · In Design", newValue: "Dev · In Dev" }])[1], designed);
assert.deepEqual(steps("In Dev", [{ _creationTime: 20, type: "moved", oldValue: "Design", newValue: "Dev" }])[1], ["designer", "waiting", undefined], "the status it left was never logged");
assert.deepEqual(steps("In Dev", [{ _creationTime: 20, type: "moved", oldValue: "Gone", newValue: "Dev" }])[2], ["developer", "now", 20], "a Team that was renamed or removed");

// A state that got another name since is still the one it was, also when its old name is another state's now.
assert.deepEqual(
  handoffSteps({
    issue: { ...people, _creationTime: 1, status: "Build" },
    team: "Dev",
    statesByTeam: new Map([["Dev", [
      { name: "Shape", type: "started", position: 0, role: "designer", formerNames: [{ name: "Work", until: 15 }] },
      { name: "Work", type: "started", position: 1, role: "qa" },
      { name: "Build", type: "started", position: 2, role: "developer" },
    ]]]),
    activities: [status(10, "Work", "Build")],
  }).map((s) => [s.role, s.stage]),
  [["productLead", "waiting"], ["designer", "past"], ["developer", "now"], ["qa", "waiting"]],
);

const at = (d: number, h: number) => new Date(2026, 8, d, h).getTime();
assert.equal(dayNumber(at(16, 23), at(16, 23)), 1);
assert.equal(dayNumber(at(16, 23), at(18, 1)), 3, "calendar days, not 24-hour ones");

// The crew: the old assignee is the lead, and someone who left keeps their slot.
const crew = crewOf({ assigneeId: "old", qaId: "gone", statusRole: "designer" }, new Map([["old", { _id: "old", name: "Old" }]]));
assert.deepEqual(crew.slots.map((s) => s.person), [{ _id: "old", name: "Old" }, null, null, { _id: "gone" }]);
assert.equal(crew.holder, "productLead");
assert.equal(holderIn(crew)?.name, "Old");

// A card on its way to another state: that state's Role has it, or else the lead, or nobody.
assert.equal(holderIn(handedTo(crew, "qa"))?._id, "gone");
assert.equal(holderIn(handedTo(crew, "developer"))?._id, "old");
assert.equal(holderIn(handedTo(crew, undefined)), undefined);
assert.equal(handedTo(crewOf({}, new Map()), "qa").holder, null);
console.log("handoff: passed");
