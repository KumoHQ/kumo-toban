/**
 * Run with: bun packages/backend/convex/notifications.test.ts
 * Who gets which notification, from the web, MCP/API and the agent.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const mention = (id: Id<"users">) => `<span data-type="mention" data-id="${id}" data-label="x">@x</span>`;

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
    const [actor, follower, mentionee, assignee, outsider] = await Promise.all(
      ["actor", "follower", "mentionee", "assignee", "outsider"].map(user),
    );
    const workspaceId = await ctx.db.insert("workspaces", { name: "W", slug: "w", prefix: "W", ownerId: actor! });
    for (const userId of [actor!, follower!, mentionee!, assignee!]) {
      await ctx.db.insert("workspaceMembers", { workspaceId, userId, role: "member" });
    }
    const team = async (name: string, identifier: string, states: string[]) => {
      const teamId = await ctx.db.insert("teams", { workspaceId, name, identifier, isPrivate: false, issueCounter: 1 });
      for (const [position, state] of states.entries()) {
        await ctx.db.insert("workflowStates", {
          teamId, workspaceId, name: state, color: "#000", type: position === 0 ? "unstarted" : "started", position, isDefault: position === 0,
        });
      }
      return teamId;
    };
    const devTeam = await team("Dev", "DEV", ["Ready For Dev", "In Dev"]);
    const qaTeam = await team("QA", "QA", ["Ready For Testing"]);
    const issueId = await ctx.db.insert("issues", {
      workspaceId, teamId: devTeam, number: 1, identifier: "DEV-1", title: "Issue",
      status: "Ready For Dev", priority: "none", sortOrder: 1, creatorId: actor!,
    });
    for (const userId of [actor!, follower!]) await ctx.db.insert("issueSubscriptions", { issueId, userId });
    return { actor: actor!, follower: follower!, mentionee: mentionee!, assignee: assignee!, outsider: outsider!, workspaceId, devTeam, qaTeam, issueId };
  });
  const notificationsOf = (userId: Id<"users">) =>
    t.run((ctx) => ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", userId)).collect());
  const follows = (userId: Id<"users">, issueId = ids.issueId) =>
    t.run(async (ctx) =>
      !!(await ctx.db.query("issueSubscriptions").withIndex("by_issue_user", (q) => q.eq("issueId", issueId).eq("userId", userId)).unique()),
    );
  const asActor = t.withIdentity({ email: "actor@test.dev" });
  return { t, ids, notificationsOf, follows, asActor };
}

type Setup = Awaited<ReturnType<typeof setup>>;
const types = (rows: { type: string }[]) => rows.map((r) => r.type).sort();
/** Each "assigned" row's data, oldest first: the Roles it records, or none. */
const assignedData = async (s: Setup, userId: Id<"users">) =>
  (await s.notificationsOf(userId)).filter((r) => r.type === "assigned").map((r) => r.data);

// Comments with mentions, from each of the three comment paths.
const commentPaths = {
  web: (s: Setup, body: string) => s.asActor.mutation(api.comments.create, { issueId: s.ids.issueId, body }),
  agent: (s: Setup, body: string) =>
    s.t.mutation(internal.comments.createFromAgent, { issueId: s.ids.issueId, workspaceId: s.ids.workspaceId, authorId: s.ids.actor, body }),
  mcp: (s: Setup, body: string) =>
    s.t.mutation(internal.api.internal.addComment, { issueId: s.ids.issueId, workspaceId: s.ids.workspaceId, authorId: s.ids.actor, body }),
};

for (const [path, comment] of Object.entries(commentPaths)) {
  const s = await setup();
  const { follower, mentionee, actor, outsider } = s.ids;
  const first = await comment(s, `<p>${mention(mentionee)} ${mention(follower)} ${mention(actor)} ${mention(outsider)} hi</p>`);

  assert.deepEqual(types(await s.notificationsOf(mentionee)), ["mentioned"], `${path}: a mentioned non-follower gets exactly one mentioned`);
  assert.equal(await s.follows(mentionee), true, `${path}: and now follows the issue`);
  assert.deepEqual(types(await s.notificationsOf(follower)), ["mentioned"], `${path}: a mentioned follower gets mentioned, not commented too`);
  assert.deepEqual(await s.notificationsOf(actor), [], `${path}: the author is never notified`);
  assert.deepEqual(await s.notificationsOf(outsider), [], `${path}: a mention of a non-member notifies nobody`);
  assert.equal(await s.follows(outsider), false, `${path}: and doesn't subscribe them`);

  // The phone opens the issue at the comment: each row names its own comment.
  for (const userId of [mentionee, follower]) {
    assert.deepEqual((await s.notificationsOf(userId)).map((r) => r.data), [{ commentId: first }], `${path}: mentioned records the comment`);
  }

  const second = await comment(s, "<p>no mentions</p>");
  assert.deepEqual(types(await s.notificationsOf(mentionee)), ["commented", "mentioned"], `${path}: a plain comment notifies followers`);
  const commented = (await s.notificationsOf(mentionee)).find((r) => r.type === "commented");
  assert.notEqual(second, first);
  assert.deepEqual(commented?.data, { commentId: second }, `${path}: commented records the new comment, not an older one`);
}

// A status change from the web stores which field changed.
{
  const s = await setup();
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  const [row] = await s.notificationsOf(s.ids.follower);
  assert.equal(row?.type, "subscribed");
  assert.equal(row?.data?.field, "status", "web: a status change stores field: status");
  assert.deepEqual(await s.notificationsOf(s.ids.actor), [], "web: the person who made the change isn't notified");

  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, title: "Renamed" });
  const rows = await s.notificationsOf(s.ids.follower);
  assert.equal(rows[rows.length - 1]?.data?.field, "title", "web: other changes store their own field");
}

// A web role assignment: "assigned", not also "updated"; losing a Role doesn't notify.
{
  const s = await setup();
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, developerId: s.ids.assignee });
  assert.deepEqual(types(await s.notificationsOf(s.ids.assignee)), ["assigned"], "web: the new developer gets one assigned");
  assert.deepEqual(await assignedData(s, s.ids.assignee), [{ roles: ["developer"] }], "web update: it records the Role");
  assert.equal(await s.follows(s.ids.assignee), true);

  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, developerId: s.ids.mentionee });
  assert.deepEqual(types(await s.notificationsOf(s.ids.assignee)), ["assigned"], "web: the former developer isn't notified");
  assert.deepEqual(types(await s.notificationsOf(s.ids.mentionee)), ["assigned"]);
}

// Two Roles at once: one notification listing both, in Role order.
{
  const s = await setup();
  const { issueId } = await s.asActor.mutation(api.issues.create, {
    workspaceId: s.ids.workspaceId, teamId: s.ids.devTeam, title: "Roles",
    qaId: s.ids.assignee, designerId: s.ids.assignee, productLeadId: s.ids.mentionee, developerId: s.ids.actor,
  });
  assert.deepEqual(await assignedData(s, s.ids.assignee), [{ roles: ["designer", "qa"] }], "web create: two Roles, one notification");
  assert.deepEqual(await assignedData(s, s.ids.mentionee), [{ roles: ["productLead"] }], "web create: it records the Role");
  assert.equal(await s.follows(s.ids.assignee, issueId), true, "web create: a new holder follows the issue");
  assert.deepEqual(await s.notificationsOf(s.ids.actor), [], "web create: the actor taking a Role isn't notified");

  await s.asActor.mutation(api.issues.update, { issueId, designerId: s.ids.follower, qaId: s.ids.follower });
  assert.deepEqual(await assignedData(s, s.ids.follower), [{ roles: ["designer", "qa"] }], "web update: two Roles, one notification");
}

// A label-only web edit still notifies followers.
{
  const s = await setup();
  const labelId = await s.t.run((ctx) => ctx.db.insert("labels", { workspaceId: s.ids.workspaceId, name: "bug", color: "#f00" }));
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, labelIds: [labelId] });
  const [row] = await s.notificationsOf(s.ids.follower);
  assert.equal(row?.data?.field, "labels", "web: a label-only edit stores field: labels");
}

// MCP/API: create, update and Team move notify like the web.
{
  const s = await setup();
  const { issueId: created } = await s.t.mutation(internal.api.internal.createIssue, {
    workspaceId: s.ids.workspaceId, teamId: s.ids.devTeam, title: "From MCP", creatorId: s.ids.actor, developerId: s.ids.assignee,
  });
  assert.deepEqual(types(await s.notificationsOf(s.ids.assignee)), ["assigned"], "mcp create: the developer is notified");
  assert.deepEqual(await assignedData(s, s.ids.assignee), [{ roles: ["developer"] }], "mcp create: it records the Role");
  assert.equal(await s.follows(s.ids.assignee, created), true, "mcp create: and follows the issue");
  assert.equal(await s.follows(s.ids.actor, created), true, "mcp create: the creator follows the issue");
  assert.deepEqual(await s.notificationsOf(s.ids.actor), []);

  await s.t.mutation(internal.api.internal.updateIssue, { issueId: s.ids.issueId, qaId: s.ids.mentionee, actorId: s.ids.actor });
  assert.deepEqual(types(await s.notificationsOf(s.ids.mentionee)), ["assigned"], "mcp update: an MCP assignment notifies the assignee");
  assert.deepEqual(await assignedData(s, s.ids.mentionee), [{ roles: ["qa"] }], "mcp update: it records the Role");
  assert.equal(await s.follows(s.ids.mentionee), true);

  await s.t.mutation(internal.api.internal.updateIssue, { issueId: s.ids.issueId, status: "In Dev", actorId: s.ids.actor });
  const status = (await s.notificationsOf(s.ids.follower)).filter((r) => r.data?.field === "status");
  assert.equal(status.length, 1, "mcp update: a status change notifies followers with field: status");

  // Unchanged values and an agent's claim token aren't changes.
  const before = (await s.notificationsOf(s.ids.follower)).length;
  await s.t.mutation(internal.api.internal.updateIssue, { issueId: s.ids.issueId, status: "In Dev", actorId: s.ids.actor });
  await s.t.mutation(internal.api.internal.updateIssue, { issueId: s.ids.issueId, agentThreadId: "agent:1", actorId: s.ids.actor });
  assert.equal((await s.notificationsOf(s.ids.follower)).length, before, "mcp update: re-sending the status or claiming notifies nobody");
  await s.t.mutation(internal.api.internal.updateIssue, { issueId: s.ids.issueId, status: "In Dev", title: "New title", actorId: s.ids.actor });
  const last = (await s.notificationsOf(s.ids.follower)).filter((r) => r.data?.field === "title");
  assert.equal(last.length, 1, "mcp update: an unchanged status doesn't mask the real change");

  const formerQa = (await s.notificationsOf(s.ids.mentionee)).length;
  await s.t.mutation(internal.api.internal.updateIssue, { issueId: s.ids.issueId, qaId: s.ids.assignee, actorId: s.ids.actor });
  assert.equal((await s.notificationsOf(s.ids.mentionee)).length, formerQa, "mcp update: the former QA isn't notified");

  await s.t.mutation(internal.api.internal.moveIssueToTeam, { issueId: s.ids.issueId, targetTeamId: s.ids.qaTeam, actorId: s.ids.actor });
  const moved = (await s.notificationsOf(s.ids.follower)).filter((r) => r.data?.field === "team");
  assert.equal(moved.length, 1, "mcp move: a Team move notifies followers with field: team");
  assert.deepEqual(await s.notificationsOf(s.ids.actor), [], "mcp: the actor is never notified");

  // The REST API assigns through the legacy assigneeId.
  await s.t.mutation(internal.api.internal.createIssue, {
    workspaceId: s.ids.workspaceId, teamId: s.ids.devTeam, title: "From REST", creatorId: s.ids.actor, assigneeId: s.ids.follower,
  });
  assert.deepEqual(await assignedData(s, s.ids.follower), [undefined], "rest create: assigneeId notifies, with no Role");

  // assigneeId and a Role for the same person: one notification, with the Role.
  await s.t.mutation(internal.api.internal.createIssue, {
    workspaceId: s.ids.workspaceId, teamId: s.ids.devTeam, title: "From REST", creatorId: s.ids.actor,
    assigneeId: s.ids.mentionee, qaId: s.ids.mentionee,
  });
  assert.deepEqual((await assignedData(s, s.ids.mentionee)).slice(1), [{ roles: ["qa"] }], "rest create: assigneeId plus QA is one, as QA");
}

// A web Team move notifies followers too.
{
  const s = await setup();
  await s.asActor.mutation(api.issues.moveToTeam, { issueId: s.ids.issueId, targetTeamId: s.ids.qaTeam });
  const [row] = await s.notificationsOf(s.ids.follower);
  assert.equal(row?.data?.field, "team", "web move: followers get field: team");
  assert.deepEqual(await s.notificationsOf(s.ids.actor), []);
}

// The Inbox shows a comment's first line, as text; other rows have none.
{
  const s = await setup();
  await s.asActor.mutation(api.comments.create, { issueId: s.ids.issueId, body: "<p>The upload is <strong>merged</strong>.</p><p>Second line</p>" });
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, title: "Renamed" });
  const rows = await s.t.withIdentity({ email: "follower@test.dev" }).query(api.notifications.list, { workspaceId: s.ids.workspaceId });
  assert.deepEqual(rows.map((r) => [r.type, r.snippet]), [["subscribed", null], ["commented", "The upload is merged."]]);
}

// Deleting an issue on the web, through the API or with its team takes its notifications too.
for (const path of ["web", "api", "team"] as const) {
  const s = await setup();
  const { issueId, devTeam, actor, follower } = s.ids;
  await s.asActor.mutation(api.comments.create, { issueId, body: "<p>Hello</p>" });
  assert.equal((await s.notificationsOf(follower)).length, 1);
  if (path === "web") await s.asActor.mutation(api.issues.remove, { issueId });
  else if (path === "api") await s.t.mutation(internal.api.internal.deleteIssue, { issueId, userId: actor });
  else {
    await s.t.run(async (ctx) => {
      const membership = await ctx.db.query("workspaceMembers").filter((q) => q.eq(q.field("userId"), actor)).first();
      await ctx.db.patch(membership!._id, { role: "admin" });
    });
    await s.asActor.mutation(api.teams.remove, { teamId: devTeam });
  }
  assert.deepEqual(await s.notificationsOf(follower), [], `${path} delete leaves no notification`);
}

console.log("notifications: all passed");
