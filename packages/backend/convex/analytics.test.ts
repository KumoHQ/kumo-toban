/**
 * Run with: bun packages/backend/convex/analytics.test.ts
 * What the analytics page counts: open issues the reader can see, and how long
 * each Role has an issue.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const HOUR = 3_600_000;

// convex-test stamps _creationTime from the clock, so the clock is moved.
let now = Date.UTC(2026, 0, 5);
Date.now = () => now;
const after = (hours: number) => { now += hours * HOUR; };

const ids = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
  const [member, stranger] = [await user("member"), await user("stranger")];
  const ws = await ctx.db.insert("workspaces", { name: "ws", slug: "ws", ownerId: stranger });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: member, role: "viewer" });
  const team = async (name: string, isPrivate: boolean) => {
    const id = await ctx.db.insert("teams", { workspaceId: ws, name, identifier: name.toUpperCase(), isPrivate, issueCounter: 9 });
    const states = [["Backlog", "unstarted", undefined], ["Building", "started", "developer"], ["Testing", "started", "qa"], ["Done", "completed", undefined], ["Dropped", "cancelled", undefined]] as const;
    for (const [position, [state, type, role]] of states.entries()) {
      await ctx.db.insert("workflowStates", { teamId: id, workspaceId: ws, name: state, color: "#000", type, role, position, isDefault: position === 0 });
    }
    return id;
  };
  return { member, stranger, ws, dev: await team("dev", false), secret: await team("secret", true) };
});

let number = 0;
/** An issue that moves through `path`, spending the hours given in each state before the last. */
async function issue(teamId: Id<"teams">, path: [string, number?][]) {
  number += 1;
  const workspaceId = ids.ws;
  const issueId = await t.run((ctx) =>
    ctx.db.insert("issues", {
      workspaceId, teamId, number, identifier: `W-${number}`, title: "x", status: path[path.length - 1]![0], priority: "none", sortOrder: number, creatorId: ids.member,
    }),
  );
  for (const [i, [state, hours = 0]] of path.slice(0, -1).entries()) {
    after(hours);
    await t.run((ctx) =>
      ctx.db.insert("activities", { issueId, workspaceId, actorId: ids.member, type: "updated", field: "status", oldValue: state, newValue: path[i + 1]![0] }),
    );
  }
}

const viewer = t.withIdentity({ email: "member@test.dev" });
const args = { workspaceId: ids.ws };
assert.deepEqual(await viewer.query(api.analytics.timeWithRoles, args), { issues: 0, roles: [] });

await issue(ids.dev, [["Backlog", 50], ["Building", 10], ["Testing", 4], ["Done"]]);
await issue(ids.dev, [["Building", 20], ["Testing", 2], ["Building", 10], ["Testing", 2], ["Done"]]); // sent back once: 30 building
await issue(ids.dev, [["Backlog", 1], ["Done"]]); // never with anyone
await issue(ids.dev, [["Building", 90], ["Testing"]]); // not finished
await issue(ids.dev, [["Building", 90], ["Dropped"]]); // cancelled
await issue(ids.dev, [["Backlog"]]);
await issue(ids.secret, [["Building", 500], ["Done"]]);
await issue(ids.secret, [["Building"]]);

const open = await viewer.query(api.analytics.openIssues, args);
assert.deepEqual(open.map((i) => [i.identifier, i.statusRole, i.teamName]).sort(), [["W-4", "qa", "dev"], ["W-6", undefined, "dev"]]);

const { issues, roles } = await viewer.query(api.analytics.timeWithRoles, args);
assert.equal(issues, 3);
assert.deepEqual(roles.map((r) => [r.role, Math.round(r.median / HOUR), r.issues]), [["developer", 20, 2], ["qa", 4, 2]]);

const stranger = t.withIdentity({ email: "stranger@test.dev" });
await assert.rejects(stranger.query(api.analytics.openIssues, args), /Access denied/);
await assert.rejects(stranger.query(api.analytics.timeWithRoles, args), /Access denied/);

// A state keeps its past when it is renamed, also when another state takes its old name.
await t.run((ctx) => ctx.db.insert("workspaceMembers", { workspaceId: ids.ws, userId: ids.stranger, role: "admin" }));
const admin = stranger;
const [building, testing] = await t.run(async (ctx) => {
  const states = await ctx.db.query("workflowStates").withIndex("by_team", (q) => q.eq("teamId", ids.dev)).collect();
  return ["Building", "Testing"].map((name) => states.find((s) => s.name === name)!._id);
});
after(1);
await admin.mutation(api.workflows.update, { stateId: building!, name: "In Dev" });
await admin.mutation(api.workflows.update, { stateId: testing!, name: "Building" });
after(1);
const hours = (found: { role: string; median: number; issues: number }[]) => found.map((r) => [r.role, Math.round(r.median / HOUR), r.issues]);
assert.deepEqual(hours((await viewer.query(api.analytics.timeWithRoles, args)).roles), [["developer", 20, 2], ["qa", 4, 2]]);

// Time in another team counts for the Role its state had there.
const moved = await t.run(async (ctx) => {
  const design = await ctx.db.insert("teams", { workspaceId: ids.ws, name: "design", identifier: "DESIGN", isPrivate: false, issueCounter: 9 });
  await ctx.db.insert("workflowStates", { teamId: design, workspaceId: ids.ws, name: "Building", color: "#000", type: "started", role: "designer", position: 0, isDefault: true });
  return await ctx.db.insert("issues", {
    workspaceId: ids.ws, teamId: design, number: 99, identifier: "W-99", title: "x", status: "Building", priority: "none", sortOrder: 99, creatorId: ids.member,
  });
});
after(7);
await admin.mutation(api.issues.moveToTeam, { issueId: moved, targetTeamId: ids.dev, targetStatus: "In Dev" });
after(20);
await admin.mutation(api.issues.update, { issueId: moved, status: "Done" });
assert.deepEqual(hours((await viewer.query(api.analytics.timeWithRoles, args)).roles), [["designer", 7, 1], ["developer", 20, 3], ["qa", 4, 2]]);
// Also once that team has another name, here one that another team has too.
await t.run(async (ctx) => {
  const design = (await ctx.db.query("teams").collect()).find((team) => team.name === "design")!;
  await ctx.db.patch(design._id, { name: "dev" });
});
assert.deepEqual(hours((await viewer.query(api.analytics.timeWithRoles, args)).roles), [["designer", 7, 1], ["developer", 20, 3], ["qa", 4, 2]]);

// Archived issues don't use up the sample.
await t.run(async (ctx) => {
  const { _id, _creationTime, ...done } = (await ctx.db.get(moved))!;
  for (let i = 0; i < 60; i++) await ctx.db.insert("issues", { ...done, isArchived: true });
});
assert.equal((await viewer.query(api.analytics.timeWithRoles, args)).issues, 4);

console.log("analytics.test.ts: all assertions passed");
