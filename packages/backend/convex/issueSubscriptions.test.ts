/**
 * Run with: bun packages/backend/convex/issueSubscriptions.test.ts
 * Follow/Unfollow, the per-user workspace mute, and the workspaces a person can
 * open on the phone.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { phoneWorkspaces } from "./lib/visibility";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const user = (name: string, platformRole: "client" | "staff" | "superadmin") =>
    ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole });
  const author = await user("author", "client");
  const reader = await user("reader", "client");
  const staff = await user("staff", "staff");
  const boss = await user("boss", "superadmin");
  const workspace = (slug: string, extra: { hiddenFromDashboard?: boolean; isArchived?: boolean } = {}) =>
    ctx.db.insert("workspaces", { name: slug, slug, ownerId: author, ...extra });
  const open = await workspace("open");
  const hidden = await workspace("hidden", { hiddenFromDashboard: true });
  const hiddenMember = await workspace("hidden-member", { hiddenFromDashboard: true });
  const archived = await workspace("archived", { isArchived: true });
  for (const [workspaceId, userId] of [[open, author], [open, reader], [archived, reader], [hiddenMember, staff]] as const) {
    await ctx.db.insert("workspaceMembers", { workspaceId, userId, role: "member" });
  }
  const team = (isPrivate: boolean) =>
    ctx.db.insert("teams", { workspaceId: open, name: isPrivate ? "Secret" : "Dev", identifier: isPrivate ? "SEC" : "DEV", isPrivate, issueCounter: 1 });
  const issue = (teamId: Id<"teams">, identifier: string) =>
    ctx.db.insert("issues", { workspaceId: open, teamId, number: 1, identifier, title: identifier, status: "Todo", priority: "none", sortOrder: 1, creatorId: author });
  const publicIssue = await issue(await team(false), "DEV-1");
  const privateIssue = await issue(await team(true), "SEC-1");
  return { author, reader, staff, boss, open, hidden, hiddenMember, archived, publicIssue, privateIssue };
});

const asAuthor = t.withIdentity({ email: "author@test.dev" });
const asReader = t.withIdentity({ email: "reader@test.dev" });
const commentedFor = (userId: Id<"users">) =>
  t.run(async (ctx) =>
    (await ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", userId)).collect()).filter((n) => n.type === "commented").length,
  );

// Follow, then unfollow: "commented" notifications stop.
const issueId = ids.publicIssue;
assert.equal(await asReader.query(api.issueSubscriptions.isFollowing, { issueId }), false);
await asReader.mutation(api.issueSubscriptions.follow, { issueId });
await asReader.mutation(api.issueSubscriptions.follow, { issueId }); // idempotent
assert.equal(await asReader.query(api.issueSubscriptions.isFollowing, { issueId }), true);
await asAuthor.mutation(api.comments.create, { issueId, body: "<p>one</p>" });
assert.equal(await commentedFor(ids.reader), 1, "a follower is told about a comment");

await asReader.mutation(api.issueSubscriptions.unfollow, { issueId });
assert.equal(await asReader.query(api.issueSubscriptions.isFollowing, { issueId }), false);
await asAuthor.mutation(api.comments.create, { issueId, body: "<p>two</p>" });
assert.equal(await commentedFor(ids.reader), 1, "unfollowing stops commented notifications");
await asReader.mutation(api.issueSubscriptions.unfollow, { issueId }); // no-op when not following

// An issue in a private team the person isn't in can't be followed.
await assert.rejects(asReader.mutation(api.issueSubscriptions.follow, { issueId: ids.privateIssue }), /Issue not found/);

// Mute: stored per user, reported back; other people's mutes are separate.
assert.deepEqual(await asReader.query(api.workspaces.listMuted, {}), []);
assert.deepEqual(await t.query(api.workspaces.listMuted, {}), [], "signed out: nothing muted");
await asReader.mutation(api.workspaces.setMuted, { workspaceId: ids.open, muted: true });
await asReader.mutation(api.workspaces.setMuted, { workspaceId: ids.open, muted: true }); // no duplicate
assert.deepEqual(await asReader.query(api.workspaces.listMuted, {}), [ids.open], "a muted workspace is reported as muted");
assert.deepEqual(await asAuthor.query(api.workspaces.listMuted, {}), [], "a mute is per user");
await asReader.mutation(api.workspaces.setMuted, { workspaceId: ids.open, muted: false });
assert.deepEqual(await asReader.query(api.workspaces.listMuted, {}), []);
await assert.rejects(
  asReader.mutation(api.workspaces.setMuted, { workspaceId: ids.hidden, muted: true }),
  /Access denied/,
  "a workspace the person can't open can't be muted",
);

// Muting doesn't stop the Inbox filling.
await asReader.mutation(api.issueSubscriptions.follow, { issueId });
await asReader.mutation(api.workspaces.setMuted, { workspaceId: ids.open, muted: true });
await asAuthor.mutation(api.comments.create, { issueId, body: "<p>three</p>" });
assert.equal(await commentedFor(ids.reader), 2, "a muted workspace still fills the Inbox");

// The workspaces each person can open on the phone.
const phone = (userId: Id<"users">) =>
  t.run(async (ctx) => (await phoneWorkspaces(ctx, (await ctx.db.get(userId))!)).map((w) => w.slug).sort());
assert.deepEqual(await phone(ids.staff), ["hidden-member", "open"], "staff don't see hidden workspaces they aren't a member of, nor archived ones");
assert.deepEqual(await phone(ids.reader), ["open"], "clients see their memberships, not archived ones");
assert.deepEqual(await phone(ids.boss), ["open"], "superadmins are staff too: no hidden workspaces they aren't a member of");

// The web list is unchanged: staff still see hidden workspaces there.
const asStaff = t.withIdentity({ email: "staff@test.dev" });
assert.deepEqual((await asStaff.query(api.workspaces.list, {})).map((w) => w.slug).sort(), ["hidden", "hidden-member", "open"]);

console.log("issueSubscriptions: all passed");
