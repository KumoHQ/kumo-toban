/**
 * Run with: bun packages/backend/convex/issueWrites.test.ts
 * The phone's writes, shared with the web: clearing a Role, ticking one
 * checklist item, the edit rule on moves and ticks, the same rule as the
 * phone's `canEdit` and `canComment`, and the MCP mention span.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";
import { mentionSpanHtml } from "./lib/commentMedia";

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
  const [creator, qa, dev, stranger, follower, admin] = await Promise.all(
    ["creator", "qa", "dev", "stranger", "follower", "admin"].map(user),
  );
  const workspaceId = await ctx.db.insert("workspaces", { name: "W", slug: "w", prefix: "W", ownerId: admin! });
  for (const userId of [creator!, qa!, dev!, stranger!, follower!]) {
    await ctx.db.insert("workspaceMembers", { workspaceId, userId, role: "member" });
  }
  await ctx.db.insert("workspaceMembers", { workspaceId, userId: admin!, role: "admin" });

  const team = async (name: string, identifier: string, states: string[]) => {
    const teamId = await ctx.db.insert("teams", { workspaceId, name, identifier, isPrivate: false, issueCounter: 3 });
    for (const [position, state] of states.entries()) {
      await ctx.db.insert("workflowStates", {
        teamId, workspaceId, name: state, color: "#000", type: position === 0 ? "unstarted" : "started", position, isDefault: position === 0,
      });
    }
    return teamId;
  };
  const devTeam = await team("Dev", "DEV", ["Ready For Dev", "In Dev"]);
  const qaTeam = await team("QA", "QA", ["Ready For Testing"]);

  const issue = (identifier: string, extra: Record<string, Id<"users">>) =>
    ctx.db.insert("issues", {
      workspaceId, teamId: devTeam, number: 1, identifier, title: identifier,
      status: "Ready For Dev", priority: "none", sortOrder: 1, creatorId: creator!, ...extra,
    });
  const dev1 = await issue("DEV-1", { qaId: qa!, developerId: dev! });
  const dev2 = await issue("DEV-2", { developerId: dev! });
  const dev3 = await issue("DEV-3", { creatorId: stranger! });
  for (const userId of [creator!, qa!, dev!, follower!]) await ctx.db.insert("issueSubscriptions", { issueId: dev1, userId });

  const checklistId = await ctx.db.insert("checklists", {
    issueId: dev1, workspaceId, name: "Acceptance", sortOrder: 1000,
    items: ["a", "b", "c"].map((id) => ({ id, text: `item ${id}`, completed: false })),
  });
  return {
    creator: creator!, qa: qa!, dev: dev!, stranger: stranger!, follower: follower!, admin: admin!,
    workspaceId, devTeam, qaTeam, dev1, dev2, dev3, checklistId,
  };
});
const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
const getIssue = (issueId: Id<"issues">) => t.run(async (ctx) => (await ctx.db.get(issueId))!);
const notificationsOf = (userId: Id<"users">) =>
  t.run((ctx) => ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", userId)).collect());
const refused = /only edit issues you created or are assigned to/;

// ─── canEdit: the phone shows edit controls only where the server allows edits ─
await t.run(async (ctx) => {
  const viewer = await ctx.db.insert("users", { name: "viewer", email: "viewer@test.dev", platformRole: "client" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ids.workspaceId, userId: viewer, role: "viewer" });
  // Staff whose membership row says "member", and staff with a viewer row.
  const staff = await ctx.db.insert("users", { name: "staff", email: "staff@test.dev", platformRole: "staff" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ids.workspaceId, userId: staff, role: "member" });
  const staffViewer = await ctx.db.insert("users", { name: "staffViewer", email: "staffViewer@test.dev", platformRole: "staff" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ids.workspaceId, userId: staffViewer, role: "viewer" });
});
const canEdit = async (name: string) => (await as(name).query(api.issues.getForPhone, { issueId: ids.dev1 }))?.canEdit;
assert.equal(await canEdit("viewer"), false, "a viewer can't edit");
assert.equal(await canEdit("stranger"), false, "nor can a member who is neither creator nor Role holder");
assert.equal(await canEdit("creator"), true, "the creator can");
assert.equal(await canEdit("dev"), true, "a Role holder can");
assert.equal(await canEdit("admin"), true, "an admin can edit any issue");
await assert.rejects(as("viewer").mutation(api.issues.update, { issueId: ids.dev1, priority: "high" }), /requires "member" role/, "and the server agrees");
await assert.rejects(as("stranger").mutation(api.issues.update, { issueId: ids.dev1, priority: "high" }), refused);
assert.equal(await canEdit("staff"), true, "staff edit every issue, whatever their member row says");
assert.equal(await canEdit("staffViewer"), false, "but not with a viewer row: every edit needs the member role");
// DEV-3 has no followers, so this edit notifies nobody the asserts below count.
await as("staff").mutation(api.issues.update, { issueId: ids.dev3, priority: "low" });
assert.equal((await getIssue(ids.dev3)).priority, "low", "and the server agrees");
await assert.rejects(as("creator").mutation(api.issues.update, { issueId: ids.dev3, priority: "high" }), refused, "a plain member is still refused there");
await assert.rejects(as("staffViewer").mutation(api.issues.update, { issueId: ids.dev3, priority: "high" }), /requires "member" role/);

// ─── canComment: the phone's comment box shows only where comments.create allows ─
const canComment = async (name: string) => (await as(name).query(api.issues.getForPhone, { issueId: ids.dev1 }))?.canComment;
assert.equal(await canComment("viewer"), false, "a viewer can't comment");
assert.equal(await canComment("stranger"), true, "any member can, Role or not");
assert.equal(await canComment("admin"), true);
// DEV-3 has no followers, so these comments notify nobody the asserts below count.
await assert.rejects(as("viewer").mutation(api.comments.create, { issueId: ids.dev3, body: "<p>hi</p>" }), /requires "member" role/, "and the server agrees");
assert.ok(await as("stranger").mutation(api.comments.create, { issueId: ids.dev3, body: "<p>hi</p>" }));

// ─── Clearing a Role, through the web's mutation ──────────────────────────
await as("creator").mutation(api.issues.update, { issueId: ids.dev1, qaId: null });
let dev1 = await getIssue(ids.dev1);
assert.equal(dev1.qaId, undefined, "null clears the Role");
assert.equal(dev1.developerId, ids.dev, "other Roles are untouched");
assert.equal(dev1.qaId === null, false, "the field is removed, not stored as null");

assert.deepEqual(await notificationsOf(ids.qa), [], "the cleared holder is not notified");
for (const userId of [ids.follower, ids.dev]) {
  const rows = await notificationsOf(userId);
  assert.deepEqual(rows.map((n) => [n.type, n.data]), [["subscribed", { field: "qaId" }]], "followers get a subscribed (\"updated\") notification naming the Role field");
}
assert.deepEqual(await notificationsOf(ids.creator), [], "the actor is not notified");

const history = await t.run((ctx) =>
  ctx.db.query("activities").withIndex("by_issue", (q) => q.eq("issueId", ids.dev1)).collect(),
);
assert.deepEqual(
  history.map((a) => [a.type, a.field, a.oldValue, a.newValue]),
  [["updated", "QA", "qa", undefined]],
  "History records the cleared Role",
);

// Clearing an empty Role is a no-op: nothing logged, nobody notified.
await as("creator").mutation(api.issues.update, { issueId: ids.dev1, designerId: null });
assert.equal((await notificationsOf(ids.follower)).length, 1, "no subscribed (\"updated\") notification for clearing an empty Role");

// The cleared holder no longer passes the edit rule; a member who never held a Role never did.
await assert.rejects(as("qa").mutation(api.issues.update, { issueId: ids.dev1, title: "x" }), refused);
await assert.rejects(as("stranger").mutation(api.issues.update, { issueId: ids.dev1, developerId: null }), refused);
assert.equal((await getIssue(ids.dev1)).developerId, ids.dev);

// ─── Clearing the other optional fields ("No project", "No cycle") ──────────
const fields = await t.run(async (ctx) => {
  const { workspaceId } = ids;
  const projectId = await ctx.db.insert("projects", { workspaceId, name: "P", status: "planned", isPrivate: false });
  const milestoneId = await ctx.db.insert("milestones", { workspaceId, projectId, name: "M", sortOrder: 1 });
  const cycleId = await ctx.db.insert("cycles", { workspaceId, name: "C", status: "active", startDate: 0, endDate: 1, creatorId: ids.admin });
  return { projectId, milestoneId, cycleId, estimate: 3 };
});
await as("staff").mutation(api.issues.update, { issueId: ids.dev3, ...fields });
await as("staff").mutation(api.issues.update, { issueId: ids.dev3, title: "x" });
const dev3 = await getIssue(ids.dev3);
for (const [field, value] of Object.entries(fields)) assert.equal(dev3[field as keyof typeof fields], value, `leaving ${field} out keeps it`);
await as("staff").mutation(api.issues.update, { issueId: ids.dev3, projectId: null, milestoneId: null, cycleId: null, estimate: null });
const cleared = await getIssue(ids.dev3);
for (const field of Object.keys(fields)) assert.equal(field in cleared, false, `null removes ${field}`);

// ─── A milestone is one of the issue's Project ─────────────────────────────
{
  const { projectId, milestoneId } = fields;
  const update = (changes: object) => as("staff").mutation(api.issues.update, { issueId: ids.dev3, ...changes });
  await update({ projectId, milestoneId });
  await update({ projectId });
  assert.equal((await getIssue(ids.dev3)).milestoneId, milestoneId, "the same Project keeps it");
  const other = await t.run((ctx) => ctx.db.insert("projects", { workspaceId: ids.workspaceId, name: "Q", status: "planned", isPrivate: false }));
  await update({ projectId: other }); // what the phone sends
  assert.equal((await getIssue(ids.dev3)).milestoneId, undefined, "leaving the Project leaves it");
  const last = (await as("staff").query(api.activities.listByIssue, { issueId: ids.dev3 })).pop();
  assert.deepEqual([last?.field, last?.oldValue, last?.newValue], ["milestoneId", "M", undefined], "and says so");

  const belongs = /belongs to another project/;
  await assert.rejects(update({ milestoneId }), belongs);
  await assert.rejects(update({ projectId: null, milestoneId }), belongs);
  const create = (changes: object) => as("staff").mutation(api.issues.create, { workspaceId: ids.workspaceId, teamId: ids.devTeam, title: "x", ...changes });
  await assert.rejects(create({ milestoneId }), belongs);
  await assert.rejects(create({ milestoneId, projectId: other }), belongs);
  await update({ projectId, milestoneId });
  assert.equal((await getIssue(ids.dev3)).milestoneId, milestoneId, "both at once");
  await update({ projectId: null });
  assert.equal((await getIssue(ids.dev3)).milestoneId, undefined, "nor without a Project");
  await update({ projectId, milestoneId });
  await t.mutation(internal.api.internal.updateIssue, { issueId: ids.dev3, actorId: ids.admin, projectId: other });
  assert.equal((await getIssue(ids.dev3)).milestoneId, undefined, "with a key too");
}

// ─── What an issue points at is in its own workspace ──────────────────────
{
  const elsewhere = await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", { name: "E", slug: "e", prefix: "E", ownerId: ids.stranger });
    const projectId = await ctx.db.insert("projects", { workspaceId, name: "Theirs", status: "planned", isPrivate: false });
    return {
      projectId,
      milestoneId: await ctx.db.insert("milestones", { workspaceId, projectId, name: "Theirs", sortOrder: 1 }),
      cycleId: await ctx.db.insert("cycles", { workspaceId, name: "Theirs", status: "active", startDate: 0, endDate: 1, creatorId: ids.stranger }),
      labelIds: [await ctx.db.insert("labels", { workspaceId, name: "Theirs", color: "#000" })],
    };
  });
  for (const [field, value] of Object.entries(elsewhere)) {
    const pointing = { [field]: value };
    await assert.rejects(as("admin").mutation(api.issues.update, { issueId: ids.dev3, ...pointing }), /not found in this workspace/, `update: ${field}`);
    await assert.rejects(
      as("admin").mutation(api.issues.create, { workspaceId: ids.workspaceId, teamId: ids.devTeam, title: "x", ...pointing }),
      /not found in this workspace/,
      `create: ${field}`,
    );
  }
  // The API and MCP write through their own mutations.
  const parentIssueId = await t.run(async (ctx) => {
    const { workspaceId } = (await ctx.db.get(elsewhere.projectId))!;
    const teamId = await ctx.db.insert("teams", { workspaceId, name: "Theirs", identifier: "E", isPrivate: false, issueCounter: 1 });
    return ctx.db.insert("issues", { workspaceId, teamId, number: 1, identifier: "E-1", title: "Theirs", status: "Todo", priority: "none", sortOrder: 1, creatorId: ids.stranger });
  });
  for (const [field, value] of Object.entries({ ...elsewhere, parentIssueId })) {
    const pointing = { [field]: value };
    await assert.rejects(
      t.mutation(internal.api.internal.updateIssue, { issueId: ids.dev3, actorId: ids.admin, ...pointing }),
      /not found in this workspace/,
      `API update: ${field}`,
    );
    await assert.rejects(
      t.mutation(internal.api.internal.createIssue, { workspaceId: ids.workspaceId, teamId: ids.devTeam, title: "x", creatorId: ids.admin, ...pointing }),
      /not found in this workspace/,
      `API create: ${field}`,
    );
  }
  const { issueId } = await as("admin").mutation(api.issues.create, { workspaceId: ids.workspaceId, teamId: ids.devTeam, title: "x", ...fields });
  assert.equal((await getIssue(issueId)).cycleId, fields.cycleId, "its own are fine");
}

// ─── checklists.toggleItem ────────────────────────────────────────────────
const snapshot = (await as("dev").query(api.checklists.listByIssue, { issueId: ids.dev1 }))[0]!;
const fromSnapshot = (itemId: string) => ({
  checklistId: ids.checklistId,
  itemId,
  completed: !snapshot.items.find((i) => i.id === itemId)!.completed,
});
// Two people tick different items from the same old list, and one of them ticks "a" twice.
await as("dev").mutation(api.checklists.toggleItem, fromSnapshot("a"));
await as("creator").mutation(api.checklists.toggleItem, fromSnapshot("b"));
await as("creator").mutation(api.checklists.toggleItem, fromSnapshot("a"));
const items = async () =>
  Object.fromEntries((await t.run(async (ctx) => (await ctx.db.get(ids.checklistId))!)).items.map((i) => [i.id, i.completed]));
assert.deepEqual(await items(), { a: true, b: true, c: false }, "both ticks from stale state persist; a repeated tick stays ticked");

await as("creator").mutation(api.checklists.toggleItem, { checklistId: ids.checklistId, itemId: "b", completed: false });
assert.deepEqual(await items(), { a: true, b: false, c: false }, "unticking works");

await assert.rejects(
  as("stranger").mutation(api.checklists.toggleItem, { checklistId: ids.checklistId, itemId: "c", completed: true }),
  refused,
  "a member who is neither creator nor Role holder can't tick",
);
await assert.rejects(
  as("qa").mutation(api.checklists.toggleItem, { checklistId: ids.checklistId, itemId: "c", completed: true }),
  refused,
  "nor can the Role holder whose Role was cleared",
);
assert.equal((await items()).c, false);
await as("admin").mutation(api.checklists.toggleItem, { checklistId: ids.checklistId, itemId: "c", completed: true });
assert.equal((await items()).c, true, "an admin can tick any issue's items");
await assert.rejects(
  as("creator").mutation(api.checklists.toggleItem, { checklistId: ids.checklistId, itemId: "nope", completed: true }),
  /Checklist item not found/,
);

// ─── moveToTeam (the web's single move) applies the edit rule ─────────────
await assert.rejects(
  as("stranger").mutation(api.issues.moveToTeam, { issueId: ids.dev2, targetTeamId: ids.qaTeam }),
  refused,
  "a member can't move a single issue they didn't create and hold no Role on",
);
assert.equal((await getIssue(ids.dev2)).teamId, ids.devTeam);

// ─── bulkUpdate applies the edit rule ─────────────────────────────────────
await assert.rejects(
  as("stranger").mutation(api.issues.bulkUpdate, { issueIds: [ids.dev3, ids.dev2], priority: "urgent" }),
  refused,
);

// ─── bulkMoveToTeam applies the edit rule ─────────────────────────────────
await assert.rejects(
  as("stranger").mutation(api.issues.bulkMoveToTeam, { issueIds: [ids.dev3, ids.dev2], targetTeamId: ids.qaTeam }),
  refused,
  "a member can't move an issue they didn't create and hold no Role on",
);
assert.equal((await getIssue(ids.dev3)).teamId, ids.devTeam, "all-or-nothing: their own issue didn't move either");
assert.equal((await getIssue(ids.dev2)).teamId, ids.devTeam);

assert.deepEqual(
  await as("stranger").mutation(api.issues.bulkMoveToTeam, { issueIds: [ids.dev3], targetTeamId: ids.qaTeam }),
  { moved: 1, skipped: 0 },
  "the creator can move their own issue",
);
assert.deepEqual(
  await as("dev").mutation(api.issues.bulkMoveToTeam, { issueIds: [ids.dev2], targetTeamId: ids.qaTeam }),
  { moved: 1, skipped: 0 },
  "a Role holder can move the issue",
);
// The mover follows DEV-1 too, so the actor rule below is tested.
await t.run((ctx) => ctx.db.insert("issueSubscriptions", { issueId: ids.dev1, userId: ids.admin }));
assert.deepEqual(
  await as("admin").mutation(api.issues.bulkMoveToTeam, { issueIds: [ids.dev1], targetTeamId: ids.qaTeam }),
  { moved: 1, skipped: 0 },
  "an admin can move any issue",
);
assert.equal((await getIssue(ids.dev2)).status, "Ready For Testing");
const left = await t.run(async (ctx) => await ctx.db.query("activities").withIndex("by_issue", (q) => q.eq("issueId", ids.dev2)).order("desc").first());
assert.deepEqual([left?.type, left?.fromTeamId], ["moved", ids.devTeam], "a move says which Team it left");
const teamMoves = async (userId: Id<"users">) =>
  (await notificationsOf(userId)).filter((n) => n.type === "subscribed" && n.data?.field === "team");
assert.equal((await teamMoves(ids.follower)).length, 1, "a bulk move notifies followers as a Team change");
assert.deepEqual(await teamMoves(ids.admin), [], "but not the mover");

// ─── A status must be one of the issue's own team ─────────────────────────
{
  const create = async (teamId: Id<"teams">) =>
    (await as("admin").mutation(api.issues.create, { workspaceId: ids.workspaceId, teamId, title: "x" })).issueId;
  const [inDev, inQa] = [await create(ids.devTeam), await create(ids.qaTeam)];
  await assert.rejects(as("admin").mutation(api.issues.update, { issueId: inDev, status: "Shipped" }), /Dev has no status called "Shipped"/);
  await assert.rejects(
    as("admin").mutation(api.issues.bulkUpdate, { issueIds: [inDev, inQa], status: "In Dev" }),
    /QA has no status called "In Dev"/,
  );
  assert.equal((await getIssue(inDev)).status, "Ready For Dev", "all-or-nothing: the one that could move didn't either");
  await as("admin").mutation(api.issues.bulkUpdate, { issueIds: [inDev], status: "In Dev" });
  assert.equal((await getIssue(inDev)).status, "In Dev");
}

// ─── The MCP comment's mention span is the shared one ─────────────────────
const commentId = await t.mutation(internal.api.internal.addComment, {
  issueId: ids.dev1, workspaceId: ids.workspaceId, authorId: ids.creator, body: "please test", mentions: [ids.qa],
});
const comment = await t.run(async (ctx) => (await ctx.db.get(commentId))!);
assert.equal(comment.body.startsWith(`<p>${mentionSpanHtml(ids.qa, "qa")}</p>`), true, comment.body);
assert.deepEqual((await getIssue(ids.dev1)).lastCommentMentionIds, [ids.qa], "the server reads the mention back");
assert.deepEqual(
  (await notificationsOf(ids.qa)).map((n) => n.type),
  ["subscribed", "mentioned"],
  "QA still follows DEV-1: the bulk move, then the mention",
);

console.log("issueWrites: all passed");
