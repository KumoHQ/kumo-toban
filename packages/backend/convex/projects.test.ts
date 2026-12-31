/**
 * Run with: bun packages/backend/convex/projects.test.ts
 * Projects: who can see a private one, how progress is counted, milestones on
 * the list, clearing the lead and dates, and written updates.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const DAY = 86_400_000;
const ids = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
  const admin = await user("admin");
  const lead = await user("lead");
  const member = await user("member");
  const viewer = await user("viewer");
  const outsider = await user("outsider");
  const ws = await ctx.db.insert("workspaces", { name: "Main", slug: "main", ownerId: admin });
  const join = (userId: Id<"users">, role: "admin" | "member" | "viewer") =>
    ctx.db.insert("workspaceMembers", { workspaceId: ws, userId, role });
  await join(admin, "admin");
  await join(lead, "member");
  await join(member, "member");
  await join(viewer, "viewer");

  const team = async (name: string, isPrivate: boolean) => {
    const id = await ctx.db.insert("teams", { workspaceId: ws, name, identifier: name.toUpperCase(), isPrivate, issueCounter: 9 });
    const states: [string, Doc<"workflowStates">["type"]][] = [
      ["Todo", "unstarted"], ["Doing", "started"], ["Done", "completed"], ["Dropped", "cancelled"],
    ];
    for (const [position, [state, type]] of states.entries()) {
      await ctx.db.insert("workflowStates", { teamId: id, workspaceId: ws, name: state, color: "#000", type, position, isDefault: position === 0 });
    }
    return id;
  };
  const dev = await team("Dev", false);
  const secretTeam = await team("Secret", true);

  const project = (name: string, extra: Partial<Doc<"projects">> = {}) =>
    ctx.db.insert("projects", { workspaceId: ws, name, status: "in_progress", isPrivate: false, ...extra });
  const open = await project("Open", { leadId: lead, startDate: 10 * DAY, targetDate: 20 * DAY });
  const hidden = await project("Hidden", { isPrivate: true, leadId: lead });
  const milestone = (projectId: Id<"projects">, name: string, sortOrder: number, targetDate?: number) =>
    ctx.db.insert("milestones", { workspaceId: ws, projectId, name, sortOrder, targetDate });
  const second = await milestone(open, "Second", 2000);
  const first = await milestone(open, "First", 1000, 15 * DAY);
  const hiddenMilestone = await milestone(hidden, "Quiet launch", 1000);

  let number = 0;
  const issue = (status: string, extra: Partial<Doc<"issues">> = {}) => {
    number += 1;
    return ctx.db.insert("issues", {
      workspaceId: ws, teamId: dev, projectId: open, number, identifier: `DEV-${number}`, title: status, status,
      priority: "none", sortOrder: number, creatorId: admin, ...extra,
    });
  };
  await issue("Todo", { milestoneId: first });
  await issue("Doing", { milestoneId: first });
  await issue("Done", { milestoneId: first });
  await issue("Done");
  await issue("Dropped", { milestoneId: first });
  await issue("Todo", { isArchived: true });
  await issue("Todo", { teamId: secretTeam, milestoneId: second });
  return { ws, admin, lead, member, outsider, open, hidden, first, second, hiddenMilestone };
});
const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
const refused = (action: Promise<unknown>, why: RegExp, message: string) => assert.rejects(action, why, message);

// ─── Private projects ─────────────────────────────────────────────────────
const hidden = { projectId: ids.hidden };
assert.equal(await as("member").query(api.projects.getById, hidden), null, "a private project reads as missing");
assert.deepEqual(await as("member").query(api.projects.listMilestones, hidden), []);
assert.deepEqual(await as("member").query(api.projects.listMembers, hidden), []);
assert.deepEqual(await as("member").query(api.projectUpdates.list, hidden), []);
await refused(as("member").mutation(api.projects.createMilestone, { ...hidden, name: "X" }), /not found/, "can't add a milestone to it");
await refused(as("member").mutation(api.projects.updateMilestone, { milestoneId: ids.hiddenMilestone, name: "X" }), /not found/, "or rename one");
await refused(as("member").mutation(api.projects.removeMilestone, { milestoneId: ids.hiddenMilestone }), /not found/, "or delete one");
await refused(as("member").mutation(api.projectUpdates.create, { ...hidden, body: "Hi" }), /not found/, "or write in it");
assert.equal((await as("lead").query(api.projects.getById, hidden))?.name, "Hidden", "its lead sees it");
assert.equal((await as("admin").query(api.projects.getById, hidden))?.milestones.length, 1, "an admin sees it");
await refused(as("outsider").query(api.projects.getById, hidden), /./, "someone outside the workspace is turned away");

// ─── Progress ─────────────────────────────────────────────────────────────
const project = await as("member").query(api.projects.getById, { projectId: ids.open });
assert.ok(project);
assert.deepEqual(project.issueStats, { total: 4, completed: 2, inProgress: 1 }, "no archived, cancelled or private-team issue is counted");
assert.deepEqual(
  project.milestones.map((m) => [m.name, m.completedCount, m.issueCount]),
  [["First", 1, 3], ["Second", 0, 0]],
  "in order, counting the same issues",
);
assert.equal((await as("admin").query(api.projects.getById, { projectId: ids.open }))?.issueStats.total, 5, "an admin sees the private team's issue too");
const listed = (await as("member").query(api.projects.list, { workspaceId: ids.ws })).find((p) => p._id === ids.open);
assert.ok(listed);
assert.deepEqual([listed.issueCount, listed.completedIssueCount, listed.startedIssueCount, listed.progress], [4, 2, 1, 50], "the list agrees");
assert.deepEqual(listed.milestones, project.milestones, "and carries the milestones, for the timeline");
assert.deepEqual((await as("member").query(api.projects.getBoard, { projectId: ids.open }))?.stats, project.issueStats, "so does the phone's board");

// ─── Lead and dates ───────────────────────────────────────────────────────
const update = (name: string, changes: Record<string, unknown>) =>
  as(name).mutation(api.projects.update, { projectId: ids.open, ...changes });
await refused(update("member", { name: "Mine" }), /Only the project lead/, "a member who doesn't lead it can't edit");
await refused(update("lead", { targetDate: 5 * DAY }), /before/, "the target can't be before the start");
await refused(
  as("admin").mutation(api.projects.create, { workspaceId: ids.ws, name: "Back to front", startDate: 9 * DAY, targetDate: 5 * DAY }),
  /before/,
  "nor in a new project",
);
await t.run((ctx) => ctx.db.patch(ids.open, { targetDate: 5 * DAY }));
await update("lead", { name: "Open still" });
assert.equal((await t.run((ctx) => ctx.db.get(ids.open)))?.name, "Open still", "one whose dates are already wrong can be renamed");
await update("lead", { startDate: null, targetDate: 5 * DAY });
await update("admin", { leadId: null, targetDate: null });
const cleared = await t.run((ctx) => ctx.db.get(ids.open));
assert.deepEqual([cleared?.leadId, cleared?.startDate, cleared?.targetDate], [undefined, undefined, undefined], "null clears a field");

// ─── Written updates ──────────────────────────────────────────────────────
const write = (name: string, body: string) => as(name).mutation(api.projectUpdates.create, { projectId: ids.open, body });
await refused(write("viewer", "Hi"), /Insufficient permissions/, "a viewer can't write");
await refused(write("member", "  \n "), /Write something/, "an empty update is refused");
const older = await write("member", "  Half way.  ");
const newer = await write("lead", "Nearly there.");
const updates = await as("viewer").query(api.projectUpdates.list, { projectId: ids.open });
assert.deepEqual(updates.map((u) => [u.body, u.author?.name]), [["Nearly there.", "lead"], ["Half way.", "member"]], "newest first, with who wrote it");
await refused(as("member").mutation(api.projectUpdates.remove, { updateId: newer }), /Only/, "only the author or an admin deletes one");
await as("member").mutation(api.projectUpdates.remove, { updateId: older });
await as("admin").mutation(api.projectUpdates.remove, { updateId: newer });
assert.deepEqual(await as("member").query(api.projectUpdates.list, { projectId: ids.open }), []);

await write("admin", "Goes with the project.");
await as("admin").mutation(api.projects.remove, { projectId: ids.open });
assert.deepEqual(await t.run((ctx) => ctx.db.query("projectUpdates").collect()), [], "deleting a project deletes its updates");

console.log("projects: all passed");
