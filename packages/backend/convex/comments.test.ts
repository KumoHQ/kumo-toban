/**
 * Run with: bun packages/backend/convex/comments.test.ts
 * Comments follow the private Team rule, from the web and phone
 * (comments.create) and from MCP, the REST API and upload links
 * (api/internal addComment), and deleting a comment, from the app or MCP,
 * deletes the notifications that point at it. The issue's comment
 * count follows every way in and out.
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
  const [me, insider, follower] = await Promise.all(["me", "insider", "follower"].map(user));
  const workspaceId = await ctx.db.insert("workspaces", { name: "W", slug: "w", ownerId: me! });
  for (const userId of [me!, insider!, follower!]) await ctx.db.insert("workspaceMembers", { workspaceId, userId, role: "member" });
  const team = (name: string, isPrivate: boolean) =>
    ctx.db.insert("teams", { workspaceId, name, identifier: name.toUpperCase(), isPrivate, issueCounter: 1 });
  const dev = await team("Dev", false);
  const secret = await team("Secret", true);
  await ctx.db.insert("teamMembers", { teamId: secret, userId: insider! });
  const issue = (identifier: string, teamId: Id<"teams">) =>
    ctx.db.insert("issues", {
      workspaceId, teamId, number: 1, identifier, title: identifier, status: "Todo", priority: "none", sortOrder: 1, creatorId: me!,
    });
  const dev1 = await issue("DEV-1", dev);
  const sec1 = await issue("SECRET-1", secret);
  await ctx.db.insert("issueSubscriptions", { issueId: dev1, userId: follower! });
  return { me: me!, insider: insider!, follower: follower!, workspaceId, dev1, sec1 };
});
const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
const fromMcp = (authorId: Id<"users">, issueId: Id<"issues">, body: string) =>
  t.mutation(internal.api.internal.addComment, { issueId, workspaceId: ids.workspaceId, authorId, body });

const commentCount = (issueId: Id<"issues">) => t.run(async (ctx) => (await ctx.db.get(issueId))?.commentCount);

// ─── The private Team rule ────────────────────────────────────────────────
await assert.rejects(as("me").mutation(api.comments.create, { issueId: ids.sec1, body: "<p>hi</p>" }), /Issue not found/, "a private Team's issue, not on the Team: no comment");
await assert.rejects(fromMcp(ids.me, ids.sec1, "<p>hi</p>"), /Issue not found/, "nor over MCP or the REST API");
assert.ok(await as("insider").mutation(api.comments.create, { issueId: ids.sec1, body: "<p>hi</p>" }), "a member of the Team can comment");
assert.ok(await fromMcp(ids.insider, ids.sec1, "<p>hi</p>"), "over MCP too");
assert.ok(await as("me").mutation(api.comments.create, { issueId: ids.dev1, body: "<p>hi</p>" }), "a public Team's issue: as before");
assert.ok(await fromMcp(ids.me, ids.dev1, "<p>hi</p>"), "over MCP too");
assert.equal(await commentCount(ids.dev1), 2, "from the app and over MCP");

// ─── Deleting a comment deletes its notifications ─────────────────────────
const notifications = () =>
  t.run(async (ctx) =>
    (await ctx.db.query("notifications").collect()).map((n) => ({ userId: n.userId, type: n.type, commentId: n.data?.commentId })),
  );
const pinging = (commentId: Id<"comments">) => async () => (await notifications()).filter((n) => n.commentId === commentId);
const body = `<p>${mentionSpanHtml(ids.me, "me")} look</p>`;

const viaApp = await as("insider").mutation(api.comments.create, { issueId: ids.dev1, body });
const viaMcp = await fromMcp(ids.insider, ids.dev1, body);
const kept = await as("insider").mutation(api.comments.create, { issueId: ids.dev1, body });
for (const commentId of [viaApp, viaMcp, kept]) {
  assert.deepEqual(
    (await pinging(commentId)()).map((n) => n.type).sort(),
    ["commented", "mentioned"],
    "each comment mentions me and pings the follower",
  );
}
const before = (await notifications()).length;

await as("insider").mutation(api.comments.remove, { commentId: viaApp });
assert.deepEqual(await pinging(viaApp)(), [], "comments.remove deletes the mentioned and commented notifications");
await t.mutation(internal.api.internal.deleteComment, { commentId: viaMcp, userId: ids.insider });
assert.deepEqual(await pinging(viaMcp)(), [], "and so does MCP's delete_comment");
assert.equal((await pinging(kept)()).length, 2, "another comment's notifications stay");
assert.equal((await notifications()).length, before - 4, "and nothing else is deleted");
assert.equal(await commentCount(ids.dev1), 3, "two before these, and the one kept");

console.log("comments: all passed");
