/**
 * Run with: bun packages/backend/convex/richText.test.ts
 * Comment bodies and issue descriptions are sanitized on every write: the web
 * and phone mutations, the issue agent, and MCP / REST / upload links.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";
import { mediaBlockHtml, mentionSpanHtml } from "./lib/commentMedia";

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const me = await ctx.db.insert("users", { name: "me", email: "me@test.dev", platformRole: "client" });
  const workspaceId = await ctx.db.insert("workspaces", { name: "W", slug: "w", prefix: "W", ownerId: me });
  await ctx.db.insert("workspaceMembers", { workspaceId, userId: me, role: "member" });
  const teamId = await ctx.db.insert("teams", { workspaceId, name: "Dev", identifier: "DEV", isPrivate: false, issueCounter: 0 });
  await ctx.db.insert("workflowStates", { teamId, workspaceId, name: "Todo", color: "#000", type: "unstarted", position: 0, isDefault: true });
  return { me, workspaceId, teamId };
});
const asMe = t.withIdentity({ email: "me@test.dev" });
const stored = (id: Id<"issues"> | Id<"comments">) => t.run(async (ctx) => (await ctx.db.get(id))!);
const description = async (id: Id<"issues">) => ((await stored(id)) as { description?: string }).description;
const body = async (id: Id<"comments">) => ((await stored(id)) as { body: string }).body;

const evil = `<p>hi <img src="https://x.dev/a.png" onerror="alert(1)"> <a href="javascript:alert(2)">x</a></p><script>alert(3)</script>`;
const harmless = `<p>hi <img src="https://x.dev/a.png"> <a href>x</a></p>`;
const evilMarkdown = `hi <img src="https://x.dev/a.png" onerror="alert(1)"> [x](javascript:alert(2))`;
const mention = `<p>${mentionSpanHtml(ids.me, "me")} look</p>`;
const media = mediaBlockHtml("https://w.convex.cloud/api/storage/abc", "demo.mp4", "video/mp4", 1234);

// ─── Issue descriptions ───────────────────────────────────────────────────
const { issueId: web } = await asMe.mutation(api.issues.create, { workspaceId: ids.workspaceId, teamId: ids.teamId, title: "web", description: evil });
assert.equal(await description(web), harmless, "issues.create");
await asMe.mutation(api.issues.update, { issueId: web, description: evil + mention });
assert.equal(await description(web), harmless + mention, "issues.update");

const { issueId: viaAgent } = await t.mutation(internal.issues.createFromAgent, {
  workspaceId: ids.workspaceId, teamId: ids.teamId, title: "agent", description: evil, creatorId: ids.me,
});
assert.equal(await description(viaAgent), harmless, "issues.createFromAgent");
await t.mutation(internal.issues.updateDescriptionFromAgent, { issueId: viaAgent, description: evil + media });
assert.equal(await description(viaAgent), harmless + media, "issues.updateDescriptionFromAgent");

const { issueId: viaApi } = await t.mutation(internal.api.internal.createIssue, {
  workspaceId: ids.workspaceId, teamId: ids.teamId, title: "mcp", description: evilMarkdown, creatorId: ids.me,
});
const created = await description(viaApi);
assert.ok(created && !/onerror|javascript:/.test(created) && created.includes(`<img src="https://x.dev/a.png">`), `MCP/REST create (markdown): ${created}`);
await t.mutation(internal.api.internal.updateIssue, { issueId: viaApi, description: evil, actorId: ids.me });
assert.equal(await description(viaApi), harmless, "MCP/REST update");

// ─── Comment bodies ───────────────────────────────────────────────────────
const comment = await asMe.mutation(api.comments.create, { issueId: web, body: mention + evil });
assert.equal(await body(comment), mention + harmless, "comments.create");
assert.deepEqual((await stored(web) as { lastCommentMentionIds?: string[] }).lastCommentMentionIds, [ids.me], "the mention still counts");
await asMe.mutation(api.comments.update, { commentId: comment, body: evil });
assert.equal(await body(comment), harmless, "comments.update");

const agentComment = await t.mutation(internal.comments.createFromAgent, {
  issueId: web, workspaceId: ids.workspaceId, authorId: ids.me, body: evil,
});
assert.equal(await body(agentComment), harmless, "comments.createFromAgent");

const mcpComment = await t.mutation(internal.api.internal.addComment, {
  issueId: web, workspaceId: ids.workspaceId, authorId: ids.me, body: evil, mentions: [ids.me], mediaHtml: media,
});
assert.equal(await body(mcpComment), mention.replace(" look", "") + harmless + media, "MCP/REST/upload-link addComment");
// mediaHtml carries caller-supplied names and MIME types (MCP, upload links): the assembled body is sanitized too.
const hostileMedia = await t.mutation(internal.api.internal.addComment, {
  issueId: web, workspaceId: ids.workspaceId, authorId: ids.me, body: "see",
  mediaHtml:
    mediaBlockHtml("https://w.convex.cloud/api/storage/abc", "v.mp4", 'video/mp4" onmouseover="alert(1)" x="', 1) +
    `<div data-type="video-attachment" onmouseover="alert(2)"></div>`,
});
assert.doesNotMatch(await body(hostileMedia), /" on[a-z]+="/, "no live handler from a hostile MIME type or mediaHtml");
await t.mutation(internal.api.internal.updateComment, { commentId: mcpComment, userId: ids.me, body: evilMarkdown });
assert.ok(!/onerror|javascript:/.test(await body(mcpComment)), "MCP updateComment (markdown)");

// ─── A body that sanitizes to nothing is refused, before anything is stored or sent ─
const follower = await t.run(async (ctx) => {
  const id = await ctx.db.insert("users", { name: "follower", email: "follower@test.dev", platformRole: "client" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ids.workspaceId, userId: id, role: "member" });
  await ctx.db.insert("issueSubscriptions", { issueId: web, userId: id });
  return id;
});
const counts = () =>
  t.run(async (ctx) => [
    (await ctx.db.query("comments").withIndex("by_issue", (q) => q.eq("issueId", web)).collect()).length,
    (await ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", follower)).collect()).length,
  ]);
const before = await counts();
const empty = /comment is empty/;
for (const hollow of [`<img src="x" onerror="alert(1)">`, `<p> &nbsp; </p><p></p>`, `<script>alert(1)</script>`, ""]) {
  await assert.rejects(asMe.mutation(api.comments.create, { issueId: web, body: hollow }), empty, `comments.create ${JSON.stringify(hollow)}`);
  await assert.rejects(
    t.mutation(internal.api.internal.addComment, { issueId: web, workspaceId: ids.workspaceId, authorId: ids.me, body: hollow }),
    empty,
    `MCP addComment ${JSON.stringify(hollow)}`,
  );
}
await assert.rejects(t.mutation(internal.comments.createFromAgent, { issueId: web, workspaceId: ids.workspaceId, authorId: ids.me, body: "<p></p>" }), empty);
await assert.rejects(asMe.mutation(api.comments.update, { commentId: comment, body: `<img src="javascript:x">` }), empty, "comments.update");
await assert.rejects(t.mutation(internal.api.internal.updateComment, { commentId: mcpComment, userId: ids.me, body: "<p> </p>" }), empty, "MCP updateComment");
assert.deepEqual(await counts(), before, "no comment stored and no one notified");
assert.equal(await body(comment), harmless, "the refused edit left the comment as it was");

// Media with no text is still a comment (MCP, upload links, the phone's photos).
const mediaOnly = await t.mutation(internal.api.internal.addComment, {
  issueId: web, workspaceId: ids.workspaceId, authorId: ids.me, body: "",
  mediaHtml: mediaBlockHtml("https://w.convex.cloud/api/storage/abc", "shot.png", "image/png", 1),
});
assert.equal(await body(mediaOnly), `<img src="https://w.convex.cloud/api/storage/abc" alt="shot.png">`, "an image alone");
await asMe.mutation(api.comments.create, { issueId: web, body: media });

console.log("richText: all passed");
