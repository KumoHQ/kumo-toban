/**
 * Run with: bun packages/backend/convex/workflowRoles.test.ts
 * Each Workflow state names the Role that has the issue while it is there, and
 * the person an issue lands with is told so, whichever way it was moved.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { holderOf } from "./lib/roles";
import { WORKSPACE_TEMPLATES } from "./lib/workspaceTemplates";
import schema from "./schema";
import { modules } from "./test.setup";

// ─── The rule ───────────────────────────────────────────────────────────────
{
  const people = { productLeadId: "lead", designerId: "design", developerId: "dev", qaId: "qa" };
  assert.deepEqual(holderOf(people, { role: "qa" }), { role: "qa", userId: "qa" });
  assert.deepEqual(holderOf({ ...people, qaId: undefined }, { role: "qa" }), { role: "productLead", userId: "lead" }, "an empty Role falls to the lead");
  assert.deepEqual(holderOf({ assigneeId: "old" }, { role: "qa" }), { role: "productLead", userId: "old" }, "the old single assignee counts as the lead");
  assert.equal(holderOf({ designerId: "design" }, { role: "qa" }), null, "no lead either: nobody has it");
  assert.equal(holderOf(people, {}), null, "a state with no Role: nobody has it");
  assert.equal(holderOf(people, undefined), null, "an unknown state: nobody has it");
}

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
    const [admin, lead, dev, qa, follower] = await Promise.all(["admin", "lead", "dev", "qa", "follower"].map(user));
    const workspaceId = await ctx.db.insert("workspaces", { name: "W", slug: "w", prefix: "W", ownerId: admin! });
    for (const userId of [lead!, dev!, qa!, follower!]) await ctx.db.insert("workspaceMembers", { workspaceId, userId, role: "member" });
    await ctx.db.insert("workspaceMembers", { workspaceId, userId: admin!, role: "admin" });
    const team = async (name: string, states: [string, Doc<"workflowStates">["role"]][]) => {
      const teamId = await ctx.db.insert("teams", { workspaceId, name, identifier: name.toUpperCase(), isPrivate: false, issueCounter: 1 });
      for (const [position, [state, role]] of states.entries()) {
        await ctx.db.insert("workflowStates", {
          teamId, workspaceId, name: state, color: "#000", type: position === 0 ? "unstarted" : "started", position, isDefault: position === 0, role,
        });
      }
      return teamId;
    };
    const devTeam = await team("Dev", [["Backlog", undefined], ["In Dev", "developer"], ["Testing", "qa"]]);
    const qaTeam = await team("QA", [["Ready For Testing", "qa"]]);
    const issueId = await ctx.db.insert("issues", {
      workspaceId, teamId: devTeam, number: 1, identifier: "W-1", title: "Issue", status: "In Dev", priority: "none", sortOrder: 1,
      creatorId: admin!, productLeadId: lead!, developerId: dev!, qaId: qa!,
    });
    // The tester deliberately does not follow it.
    for (const userId of [admin!, lead!, dev!, follower!]) await ctx.db.insert("issueSubscriptions", { issueId, userId });
    return { admin: admin!, lead: lead!, dev: dev!, qa: qa!, follower: follower!, workspaceId, devTeam, qaTeam, issueId };
  });
  const dataOf = (userId: Id<"users">) =>
    t.run(async (ctx) =>
      (await ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", userId)).collect()).map((r) => [r.type, r.data]),
    );
  const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
  return { t, ids, dataOf, as };
}
type Setup = Awaited<ReturnType<typeof setup>>;

// ─── Landing with someone ───────────────────────────────────────────────────

const moves: Record<string, { field: string; run: (s: Setup) => Promise<unknown> }> = {
  "web status": { field: "status", run: (s) => s.as("admin").mutation(api.issues.update, { issueId: s.ids.issueId, status: "Testing" }) },
  "API status": { field: "status", run: (s) => s.t.mutation(internal.api.internal.updateIssue, { issueId: s.ids.issueId, status: "Testing", actorId: s.ids.admin }) },
  "web Team move": { field: "team", run: (s) => s.as("admin").mutation(api.issues.moveToTeam, { issueId: s.ids.issueId, targetTeamId: s.ids.qaTeam }) },
  "web bulk move": { field: "team", run: (s) => s.as("admin").mutation(api.issues.bulkMoveToTeam, { issueIds: [s.ids.issueId], targetTeamId: s.ids.qaTeam }) },
  "API Team move": {
    field: "team",
    run: (s) => s.t.mutation(internal.api.internal.moveIssueToTeam, { issueId: s.ids.issueId, targetTeamId: s.ids.qaTeam, actorId: s.ids.admin }),
  },
};
for (const [path, { field, run }] of Object.entries(moves)) {
  const s = await setup();
  await run(s);
  assert.deepEqual(await s.dataOf(s.ids.qa), [["subscribed", { field, handed: true }]], `${path}: the tester is told once that they have it, following or not`);
  for (const other of [s.ids.follower, s.ids.dev, s.ids.lead]) {
    assert.deepEqual(await s.dataOf(other), [["subscribed", { field }]], `${path}: everyone else gets the plain update`);
  }
  assert.deepEqual(await s.dataOf(s.ids.admin), [], `${path}: the person who moved it isn't notified`);
}

// Handing an issue to yourself is silent.
{
  const s = await setup();
  await s.as("qa").mutation(api.issues.update, { issueId: s.ids.issueId, status: "Testing" });
  assert.deepEqual(await s.dataOf(s.ids.qa), []);
}

// Nobody in the Role: the lead gets it. Then into a state nobody has: no one is handed it.
{
  const s = await setup();
  await s.t.run((ctx) => ctx.db.patch(s.ids.issueId, { qaId: undefined }));
  await s.as("admin").mutation(api.issues.update, { issueId: s.ids.issueId, status: "Testing" });
  assert.deepEqual(await s.dataOf(s.ids.lead), [["subscribed", { field: "status", handed: true }]]);
  await s.as("admin").mutation(api.issues.update, { issueId: s.ids.issueId, status: "Backlog" });
  assert.deepEqual((await s.dataOf(s.ids.lead))[1], ["subscribed", { field: "status" }], "a state nobody has hands it to no one");
}

// The same person still has it: a plain update, not a handover.
{
  const s = await setup();
  await s.t.run((ctx) => ctx.db.patch(s.ids.issueId, { qaId: s.ids.dev }));
  await s.as("admin").mutation(api.issues.update, { issueId: s.ids.issueId, status: "Testing" });
  assert.deepEqual(await s.dataOf(s.ids.dev), [["subscribed", { field: "status" }]]);
}

// Given the Role and the issue at once: "assigned" says it, so nothing more. Losing the Role passes the issue to the lead.
{
  const s = await setup();
  await s.as("admin").mutation(api.issues.update, { issueId: s.ids.issueId, status: "Testing", qaId: s.ids.follower });
  assert.deepEqual(await s.dataOf(s.ids.follower), [["assigned", { roles: ["qa"] }]]);
  await s.as("admin").mutation(api.issues.update, { issueId: s.ids.issueId, qaId: null });
  assert.deepEqual((await s.dataOf(s.ids.lead)).slice(-1)[0], ["subscribed", { field: "qaId", handed: true }], "clearing the Role hands it to the lead");
}

// An ordinary edit hands it to no one.
{
  const s = await setup();
  await s.as("admin").mutation(api.issues.update, { issueId: s.ids.issueId, title: "Renamed" });
  assert.deepEqual(await s.dataOf(s.ids.dev), [["subscribed", { field: "title" }]]);
}

// The bulk bar tells only whoever now has the issue, once, and logs each issue's status change.
{
  const s = await setup();
  const second = await s.t.run(async (ctx) => {
    const { _id, _creationTime, ...first } = (await ctx.db.get(s.ids.issueId))!;
    return ctx.db.insert("issues", { ...first, number: 2, identifier: "W-2", status: "Testing" });
  });
  await s.as("admin").mutation(api.issues.bulkUpdate, { issueIds: [s.ids.issueId, second, s.ids.issueId], status: "Testing" });
  assert.deepEqual(await s.dataOf(s.ids.qa), [["subscribed", { field: "status", handed: true }]], "one of the two was already with the tester");
  for (const other of [s.ids.follower, s.ids.dev, s.ids.lead]) assert.deepEqual(await s.dataOf(other), []);
  const log = await s.t.run(async (ctx) => (await ctx.db.query("activities").collect()).map((a) => [a.issueId, a.field, a.oldValue, a.newValue]));
  assert.deepEqual(log, [[s.ids.issueId, "status", "In Dev", "Testing"]]);
  await s.as("admin").mutation(api.issues.bulkUpdate, { issueIds: [second], qaId: s.ids.dev });
  assert.deepEqual(await s.dataOf(s.ids.dev), [["assigned", { roles: ["qa"] }]], "a new tester is told once, though they have it now too");
  await s.as("admin").mutation(api.issues.bulkUpdate, { issueIds: [s.ids.issueId, second], developerId: s.ids.follower });
  assert.deepEqual(await s.dataOf(s.ids.follower), [["assigned", { roles: ["developer"] }], ["assigned", { roles: ["developer"] }]], "so is someone whose turn it is not");
}

// ─── What the lists show ────────────────────────────────────────────────────
{
  const s = await setup();
  const [row] = await s.as("admin").query(api.issues.list, { workspaceId: s.ids.workspaceId });
  assert.deepEqual([row!.statusType, row!.statusRole], ["started", "developer"]);
  await s.t.run((ctx) => ctx.db.patch(s.ids.issueId, { status: "Gone" }));
  const [lost] = await s.as("admin").query(api.issues.list, { workspaceId: s.ids.workspaceId });
  assert.deepEqual([lost!.statusType, lost!.statusRole], [undefined, undefined], "a state that was renamed or removed");
}

// ─── Settings ───────────────────────────────────────────────────────────────
{
  const s = await setup();
  const role = (id: Id<"workflowStates">) => s.t.run(async (ctx) => (await ctx.db.get(id))?.role ?? null);
  const stateId = await s.as("admin").mutation(api.workflows.create, { teamId: s.ids.devTeam, name: "In Design", color: "#000", type: "started", role: "designer" });
  assert.equal(await role(stateId), "designer");
  await s.as("admin").mutation(api.workflows.update, { stateId, role: "qa" });
  assert.equal(await role(stateId), "qa");
  await s.as("admin").mutation(api.workflows.update, { stateId, name: "Design" });
  assert.equal(await role(stateId), "qa", "leaving the Role out keeps it");
  await s.as("admin").mutation(api.workflows.update, { stateId, role: null });
  assert.equal(await role(stateId), null, "null means nobody");
  await assert.rejects(s.as("dev").mutation(api.workflows.update, { stateId, role: "developer" }), "a member can't change it");
}

// ─── New teams ──────────────────────────────────────────────────────────────
{
  const open = WORKSPACE_TEMPLATES.flatMap((w) => w.teams.flatMap((team) => team.workflowStates)).filter((state) => state.type === "unstarted" || state.type === "started");
  assert.deepEqual(open.filter((state) => !state.role).map((state) => state.name), [], "every open template state says who has it");

  const s = await setup();
  const teamId = await s.as("admin").mutation(api.teams.create, { workspaceId: s.ids.workspaceId, name: "New", identifier: "NEW" });
  const states = await s.as("admin").query(api.workflows.listByTeam, { teamId });
  assert.deepEqual(states.map((state) => [state.name, state.role]), [
    ["Backlog", undefined], ["Todo", "productLead"], ["In Design", "designer"], ["In Progress", "developer"], ["In QA", "qa"], ["Done", undefined], ["Cancelled", undefined],
  ]);
}

console.log("workflowRoles ok");
