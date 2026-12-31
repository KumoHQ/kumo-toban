/**
 * Run with: bun packages/backend/convex/teamSetup.test.ts
 * Setting up a workspace and a Team, and changing a Team's states afterwards.
 */

import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { Role } from "./lib/roles";
import { workflowFor } from "./lib/workspaceTemplates";
import schema from "./schema";
import { modules } from "./test.setup";

// ─── The states of a new Team ───────────────────────────────────────────────
{
  const path = (...roles: Role[]) => workflowFor(roles).map((s) => [s.name, s.role ?? null]);
  const rest = [["Done", null], ["Cancelled", null]];
  assert.deepEqual(path("qa", "productLead", "developer", "designer"), [
    ["Backlog", null], ["Todo", "productLead"], ["In Design", "designer"], ["In Progress", "developer"], ["In QA", "qa"], ...rest,
  ], "in the order of the crew, whatever order they come in");
  assert.deepEqual(path("developer"), [["Backlog", null], ["Todo", "developer"], ["In Progress", "developer"], ...rest], "without a lead, Todo is with the first person");
  assert.deepEqual(path("designer"), [["Backlog", null], ["Todo", "designer"], ["In Design", "designer"], ...rest]);
  assert.deepEqual(path("productLead"), [["Backlog", null], ["Todo", "productLead"], ["In Progress", "productLead"], ...rest], "there is always a state for started work");
  assert.deepEqual(workflowFor(["qa"]).map((s) => [s.position, s.isDefault]), [[0, true], [1, false], [2, false], [3, false], [4, false]]);
}

// ─── The first workspace on a new server ────────────────────────────────────
{
  const t = convexTest(schema, modules);
  // Someone who signs in with an emailed code has an empty name, so they are called by their address.
  const as = (name: string) => t.withIdentity({ email: `${name}@test.dev`, name: "" });
  assert.equal(await t.query(api.workspaces.canCreate, {}), false, "signed out");
  assert.equal(await as("first").query(api.workspaces.canCreate, {}), true, "somebody has to go first");
  assert.equal((await as("first").query(api.workspaces.checkPrefix, { prefix: "FNT" })).available, true, "their user row is made with the workspace, so there is none yet");
  const pages = readdirSync(`${import.meta.dir}/../../../apps/web/src/app`, { withFileTypes: true }).filter((f) => f.isDirectory() && /^[a-z][a-z-]*$/.test(f.name)); // no workspace can have a name with a dot
  for (const { name: slug } of pages) {
    await assert.rejects(as("first").mutation(api.workspaces.create, { name: "One", slug }), /used by the app itself/, `the app has its own page at /${slug}`);
  }
  const { workspaceId, teamId } = await as("first").mutation(api.workspaces.create, {
    name: "Fieldnote", slug: "fieldnote", prefix: "FLD", teamName: " Mobile ", roles: ["productLead", "developer"],
  });
  const team = (await as("first").query(api.teams.getById, { teamId: teamId! }))!;
  assert.deepEqual([team.name, team.identifier, team.workspaceId], ["Mobile", "MOBIL", workspaceId]);
  assert.deepEqual(team.workflowStates.map((s) => s.name), ["Backlog", "Todo", "In Progress", "Done", "Cancelled"]);
  assert.deepEqual(team.members.map((m) => m.user?.name), ["first"]);

  assert.equal(await as("first").query(api.workspaces.canCreate, {}), false);
  assert.equal(await as("second").query(api.workspaces.canCreate, {}), false);
  await assert.rejects(as("second").mutation(api.workspaces.create, { name: "Two", slug: "two" }), /Client users cannot create workspaces/);
}

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
    const [admin, member, outsider] = [await user("admin"), await user("member"), await user("outsider")];
    const workspaceId = await ctx.db.insert("workspaces", { name: "W", slug: "w", prefix: "W", ownerId: admin });
    await ctx.db.insert("workspaceMembers", { workspaceId, userId: admin, role: "admin" });
    await ctx.db.insert("workspaceMembers", { workspaceId, userId: member, role: "member" });
    return { admin, member, outsider, workspaceId };
  });
  const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
  const team = async (name: string, isPrivate = false) => {
    const teamId = await as("admin").mutation(api.teams.create, { workspaceId: ids.workspaceId, name, identifier: name.toUpperCase().slice(0, 5), isPrivate });
    const states = await as("admin").query(api.workflows.listByTeam, { teamId });
    return { teamId, state: (label: string) => states.find((s) => s.name === label)!._id };
  };
  let number = 0;
  const issue = (teamId: Id<"teams">, status: string, fields: Partial<Doc<"issues">> = {}) =>
    t.run((ctx) =>
      ctx.db.insert("issues", {
        workspaceId: ids.workspaceId, teamId, number: ++number, identifier: `W-${number}`, title: "Issue", status, priority: "none", sortOrder: 1, creatorId: ids.admin, ...fields,
      }),
    );
  const view = (status: string[], teamId?: Id<"teams">) =>
    t.run((ctx) =>
      ctx.db.insert("views", {
        workspaceId: ids.workspaceId, teamId, creatorId: ids.admin, name: "View", color: "#000", groupBy: "status", sortBy: "priority", isShared: true, sortOrder: 1,
        filters: { status, priority: [], assigneeId: [], labelId: [] },
      }),
    );
  return { t, ids, as, team, issue, view };
}

// ─── Renaming a state ───────────────────────────────────────────────────────
{
  const { t, as, team, issue, view } = await setup();
  const [dev, web] = [await team("Dev"), await team("Web")];
  const [moved, archived, elsewhere, other] = [
    await issue(dev.teamId, "In QA"), await issue(dev.teamId, "In QA", { isArchived: true }), await issue(web.teamId, "In QA"), await issue(dev.teamId, "Todo"),
  ];
  const [ofTeam, ofOther, ofAll] = [await view(["Todo", "In QA"], dev.teamId), await view(["In QA"], web.teamId), await view(["In QA", "Done"])];

  await as("admin").mutation(api.workflows.update, { stateId: dev.state("In QA"), name: " Testing " });
  const status = (id: Id<"issues">) => t.run(async (ctx) => (await ctx.db.get(id))!.status);
  assert.deepEqual([await status(moved), await status(archived), await status(elsewhere), await status(other)], ["Testing", "Testing", "In QA", "Todo"]);
  const filter = (id: Id<"views">) => t.run(async (ctx) => (await ctx.db.get(id))!.filters.status);
  assert.deepEqual(await filter(ofTeam), ["Todo", "Testing"]);
  assert.deepEqual(await filter(ofOther), ["In QA"]);
  assert.deepEqual(await filter(ofAll), ["In QA", "Testing", "Done"], "Web still has an In QA");
  await as("admin").mutation(api.workflows.update, { stateId: web.state("In QA"), name: "Testing" });
  assert.deepEqual(await filter(ofAll), ["Testing", "Done"], "the last one takes the old name with it");

  await assert.rejects(as("admin").mutation(api.workflows.update, { stateId: dev.state("In QA"), name: "todo" }), /already has a state called "Todo"/);
  await assert.rejects(as("admin").mutation(api.workflows.update, { stateId: dev.state("In QA"), name: "  " }), /Give the state a name/);
  await assert.rejects(as("admin").mutation(api.workflows.create, { teamId: dev.teamId, name: "Done ", type: "started" }), /already has a state called "Done"/);
  await as("admin").mutation(api.workflows.update, { stateId: dev.state("Todo"), name: "To do" });
  await as("admin").mutation(api.workflows.update, { stateId: dev.state("Todo"), name: "TO DO" });
  assert.equal(await status(other), "TO DO", "a change of case only");
}

// A long list moves in several goes, and ends on the newest name.
{
  const { t, as, team, issue } = await setup();
  const { teamId, state } = await team("Dev");
  const done = await issue(teamId, "Done");
  const { _id, _creationTime, ...first } = (await t.run((ctx) => ctx.db.get(done)))!;
  await t.run(async (ctx) => {
    for (let i = 0; i < 1100; i++) await ctx.db.insert("issues", first);
  });
  await as("admin").mutation(api.workflows.update, { stateId: state("Done"), name: "Shipped" });
  await as("admin").mutation(api.workflows.update, { stateId: state("Done"), name: "Live" });
  await t.finishAllScheduledFunctions(() => {});
  assert.deepEqual([...new Set(await t.run(async (ctx) => (await ctx.db.query("issues").collect()).map((i) => i.status)))], ["Live"]);
}

// ─── A Team can always start and finish work ────────────────────────────────
{
  const { t, as, team, issue } = await setup();
  const { teamId, state } = await team("Dev");
  const admin = as("admin");
  const remove = (name: string) => admin.mutation(api.workflows.remove, { stateId: state(name) });
  await assert.rejects(admin.mutation(api.workflows.update, { stateId: state("Done"), type: "started" }), /counts as finished/);
  await assert.rejects(remove("Done"), /counts as finished/);
  await assert.rejects(remove("Backlog"), /New issues start in this state/);
  await admin.mutation(api.workflows.setDefault, { stateId: state("Todo") });
  await remove("Backlog");
  await assert.rejects(admin.mutation(api.workflows.update, { stateId: state("Todo"), type: "started" }), /counts as not started/);

  const inQa = await issue(teamId, "In QA");
  assert.deepEqual((await admin.query(api.teams.getById, { teamId }))!.workflowStates.map((s) => s.issueCount), [0, 0, 0, 1, 0, 0]);
  await assert.rejects(remove("In QA"), /There are issues in this state/);
  await t.run((ctx) => ctx.db.patch(inQa, { isArchived: true }));
  assert.equal((await admin.query(api.teams.getById, { teamId }))!.workflowStates[3]!.issueCount, 0);
  await assert.rejects(remove("In QA"), /There are archived issues/);
  await t.run((ctx) => ctx.db.delete(inQa));
  await remove("In QA");

  // A team left without a finished state before this rule can be put right.
  await t.run((ctx) => ctx.db.patch(state("Done"), { type: "started" }));
  await admin.mutation(api.workflows.update, { stateId: state("Done"), type: "completed" });
}

// ─── Who can read a Team ────────────────────────────────────────────────────
{
  const { ids, as, team } = await setup();
  const [open, secret] = [await team("Open"), await team("Secret", true)];
  const names = (teams: { teamId: string; states: unknown[] }[]) => teams.map((x) => x.states.length > 0);
  const both = { teamIds: [open.teamId, secret.teamId] };
  assert.deepEqual(names(await as("admin").query(api.workflows.listByTeams, both)), [true, true]);
  assert.deepEqual(names(await as("member").query(api.workflows.listByTeams, both)), [true, false]);
  assert.deepEqual(await as("member").query(api.workflows.listByTeam, { teamId: secret.teamId }), []);
  assert.equal(await as("member").query(api.teams.getById, { teamId: secret.teamId }), null);
  await as("admin").mutation(api.teams.addMember, { teamId: secret.teamId, userId: ids.member });
  assert.deepEqual(names(await as("member").query(api.workflows.listByTeams, both)), [true, true]);
  await assert.rejects(as("outsider").query(api.workflows.listByTeams, both), /Access denied/);
}

console.log("teamSetup ok");
