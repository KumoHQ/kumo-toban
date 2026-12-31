/**
 * Run with: bun packages/backend/convex/unreadCounts.test.ts
 * Unread counts, the Unread filter and "mark read for issue".
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const me = await ctx.db.insert("users", { name: "me", email: "me@test.dev", platformRole: "client" });
  const other = await ctx.db.insert("users", { name: "other", email: "other@test.dev", platformRole: "client" });
  const workspace = async (slug: string, extra: { isArchived?: boolean } = {}) => {
    const id = await ctx.db.insert("workspaces", { name: slug, slug, ownerId: me, ...extra });
    for (const userId of [me, other]) await ctx.db.insert("workspaceMembers", { workspaceId: id, userId, role: "member" });
    return id;
  };
  const main = await workspace("main");
  const quiet = await workspace("quiet");
  const archived = await workspace("archived", { isArchived: true });
  const teamId = await ctx.db.insert("teams", { workspaceId: main, name: "Dev", identifier: "DEV", isPrivate: false, issueCounter: 2 });
  const issue = (identifier: string) =>
    ctx.db.insert("issues", { workspaceId: main, teamId, number: 1, identifier, title: identifier, status: "Todo", priority: "none", sortOrder: 1, creatorId: me });
  return { me, other, main, quiet, archived, issueA: await issue("DEV-1"), issueB: await issue("DEV-2") };
});

type Row = Pick<Doc<"notifications">, "type" | "workspaceId"> & Partial<Pick<Doc<"notifications">, "read" | "issueId" | "data" | "userId" | "actorId">>;
const insert = (rows: Row[]) =>
  t.run(async (ctx) => {
    for (const row of rows) {
      await ctx.db.insert("notifications", { userId: ids.me, actorId: ids.other, read: false, ...row });
    }
  });
const asMe = t.withIdentity({ email: "me@test.dev" });

// The Unread filter returns an unread row older than the newest 50, from that workspace only.
await insert([{ type: "commented", workspaceId: ids.main, issueId: ids.issueB }]);
await insert([{ type: "commented", workspaceId: ids.quiet }]);
await insert(Array.from({ length: 60 }, () => ({ type: "commented" as const, workspaceId: ids.main, issueId: ids.issueA, read: true })));
const all = await asMe.query(api.notifications.list, { workspaceId: ids.main });
assert.equal(all.length, 50, "the default list stops at 50");
assert.equal(all.some((n) => !n.read), false, "the old unread row is past the newest 50");
const unread = await asMe.query(api.notifications.list, { workspaceId: ids.main, unreadOnly: true });
assert.deepEqual(unread.map((n) => n.issueIdentifier), ["DEV-2"], "unreadOnly finds it");

// Counts: only kinds that push, only openable workspaces, muted ones out of total.
await insert([
  { type: "assigned", workspaceId: ids.main, issueId: ids.issueA },
  { type: "mentioned", workspaceId: ids.main, issueId: ids.issueA },
  { type: "subscribed", workspaceId: ids.main, issueId: ids.issueA, data: { field: "status" } },
  { type: "subscribed", workspaceId: ids.main, issueId: ids.issueA, data: { field: "team" } },
  { type: "subscribed", workspaceId: ids.main, issueId: ids.issueA, data: { field: "title" } },
  { type: "subscribed", workspaceId: ids.main, issueId: ids.issueA },
  { type: "commented", workspaceId: ids.quiet },
  { type: "commented", workspaceId: ids.archived },
]);
let counts = await asMe.query(api.notifications.getUnreadCounts, {});
assert.equal(counts.byWorkspace[ids.main], 5, "commented + assigned + mentioned + status + team; a non-status updated doesn't count");
assert.equal(counts.byWorkspace[ids.archived], undefined, "an archived workspace isn't counted");
assert.equal(counts.total, 7);

await asMe.mutation(api.workspaces.setMuted, { workspaceId: ids.quiet, muted: true });
counts = await asMe.query(api.notifications.getUnreadCounts, {});
assert.equal(counts.total, 5, "a muted workspace is left out of total");
assert.equal(counts.byWorkspace[ids.quiet], 2, "but keeps its own count for the switcher");
assert.deepEqual(await t.query(api.notifications.getUnreadCounts, {}), { total: 0, byWorkspace: {} }, "signed out: nothing");

// markReadForIssue clears only that issue's notifications, and only mine.
await insert([{ type: "commented", workspaceId: ids.main, issueId: ids.issueA, userId: ids.other, actorId: ids.me }]);
const unreadFor = (userId: Id<"users">, issueId: Id<"issues">) =>
  t.run(async (ctx) =>
    (await ctx.db.query("notifications").withIndex("by_user_issue_read", (q) => q.eq("userId", userId).eq("issueId", issueId).eq("read", false)).collect()).length,
  );
assert.equal(await unreadFor(ids.me, ids.issueA), 6);
const { updated } = await asMe.mutation(api.notifications.markReadForIssue, { issueId: ids.issueA });
assert.equal(updated, 6);
assert.equal(await unreadFor(ids.me, ids.issueA), 0, "that issue's notifications are read");
assert.equal(await unreadFor(ids.me, ids.issueB), 1, "another issue's stay unread");
assert.equal(await unreadFor(ids.other, ids.issueA), 1, "another person's stay unread");
assert.equal((await asMe.query(api.notifications.getUnreadCounts, {})).byWorkspace[ids.main], 1, "counts follow");

// An issue that has since moved out of reach reads the same as a deleted one, and so does a comment on another issue.
{
  const comments = await t.run(async (ctx) => {
    const comment = (issueId: Id<"issues">) => ctx.db.insert("comments", { issueId, workspaceId: ids.main, authorId: ids.other, body: "<p>Hello</p>" });
    return { onA: await comment(ids.issueA), onB: await comment(ids.issueB) };
  });
  await insert([
    { type: "commented", workspaceId: ids.main, issueId: ids.issueA, data: { commentId: comments.onA } },
    { type: "commented", workspaceId: ids.main, issueId: ids.issueA, data: { commentId: comments.onB } },
  ]);
  const newest = async () => (await asMe.query(api.notifications.list, { workspaceId: ids.main })).slice(0, 2).map((n) => [n.issueIdentifier, n.issueTitle, n.snippet]);
  assert.deepEqual(await newest(), [["DEV-1", "DEV-1", null], ["DEV-1", "DEV-1", "Hello"]]);
  await t.run(async (ctx) => {
    const teamId = await ctx.db.insert("teams", { workspaceId: ids.main, name: "Secret", identifier: "SEC", isPrivate: true, issueCounter: 0 });
    await ctx.db.patch(ids.issueA, { teamId });
  });
  assert.deepEqual(await newest(), [[null, null, null], [null, null, null]]);
  // More than 50 of those don't push out an older one about an issue that can still be seen, and only the newest few are given.
  const rows = await asMe.query(api.notifications.list, { workspaceId: ids.main });
  assert.deepEqual(rows.map((n) => [n.issueIdentifier, n.read]), [...Array(2).fill([null, false]), ...Array(10).fill([null, true]), ["DEV-2", false]]);
  // However many read ones are newer, an unread one is still listed.
  await insert(Array.from({ length: 15 }, () => ({ type: "commented" as const, workspaceId: ids.main, issueId: ids.issueA, read: true })));
  assert.equal((await asMe.query(api.notifications.list, { workspaceId: ids.main })).filter((n) => !n.read && !n.issueIdentifier).length, 2);
}

console.log("unreadCounts: all passed");
