/**
 * Run with: bun packages/backend/convex/lib/pushMessage.test.ts
 * The push message for a notification.
 */

import assert from "node:assert/strict";
import { firstLine, pushMessage, type PushInput } from "./pushMessage";

const base: PushInput = {
  notification: { _id: "n1", type: "commented", data: { commentId: "c1" } },
  actorName: "Omar",
  workspace: { _id: "w1", name: "Acme", slug: "acme" },
  issue: { _id: "i1", identifier: "KUMO-61", title: "Push notifications", status: "Testing" },
  commentHtml: "<h2>Ready</h2><p><strong>Looks</strong> good</p>",
  badge: 4,
};
const titleOf = (notification: PushInput["notification"], extra: Partial<PushInput> = {}) =>
  pushMessage({ ...base, notification, ...extra }).title;

// 1. The whole message for a comment: the event, the workspace, the issue title then the comment's first line.
assert.deepEqual(pushMessage(base), {
  title: "Omar commented on KUMO-61",
  subtitle: "Acme",
  body: "Push notifications\nReady",
  badge: 4,
  sound: "default",
  priority: "high",
  threadId: "i1",
  channelId: "comments",
  data: { url: "/acme/issue/KUMO-61", workspaceId: "w1", issueId: "i1", notificationId: "n1", commentId: "c1" },
});

// 2. Titles, and each kind's Android channel.
assert.equal(titleOf({ _id: "n1", type: "mentioned", data: { commentId: "c1" } }), "Omar mentioned you on KUMO-61");
assert.equal(titleOf({ _id: "n1", type: "assigned", data: { roles: ["qa"] } }), "Omar assigned you as QA on KUMO-61");
assert.equal(
  titleOf({ _id: "n1", type: "assigned", data: { roles: ["productLead", "designer", "qa"] } }),
  "Omar assigned you as Product Lead, Designer and QA on KUMO-61",
);
assert.equal(titleOf({ _id: "n1", type: "assigned" }), "Omar assigned you to KUMO-61", "a row from before Roles were recorded");
assert.equal(titleOf({ _id: "n1", type: "subscribed", data: { field: "status" } }), "KUMO-61 moved to Testing");
assert.equal(titleOf({ _id: "n1", type: "subscribed", data: { field: "status", handed: true } }), "Omar handed you KUMO-61", "to the person who has it now");
assert.equal(titleOf({ _id: "n1", type: "subscribed", data: { field: "team" } }, { teamName: "QA" }), "KUMO-61 moved to Team QA");
assert.deepEqual(
  (["assigned", "mentioned", "commented", "subscribed"] as const).map((type) => pushMessage({ ...base, notification: { _id: "n1", type } }).channelId),
  ["assignments", "mentions", "comments", "status"],
);

// 3. No comment: the body is the issue title alone, and there's no commentId to open at.
const assigned = pushMessage({ ...base, notification: { _id: "n1", type: "assigned", data: { roles: ["qa"] } }, commentHtml: undefined });
assert.equal(assigned.body, "Push notifications");
assert.equal("commentId" in assigned.data, false);

// 4. The comment's first line: plain, skipping empty lines and code fences, at most 140 characters.
assert.equal(firstLine("<pre><code>npm test</code></pre><p>after</p>"), "npm test");
assert.equal(firstLine("<ul><li>one</li></ul>"), "one");
assert.equal(firstLine('<p><span data-type="mention" data-id="u1" data-label="me">@me</span> can you check?</p>'), "@me can you check?");
assert.equal(firstLine("<p></p>"), "");
const long = firstLine(`<p>${"a".repeat(200)}</p>`);
assert.equal(Array.from(long).length, 140);
assert.ok(long.endsWith("…"));

// 5. Expo rejects a push over 4096 bytes: a long issue title, workspace or actor name is cut to fit.
const huge = pushMessage({
  ...base,
  actorName: "名前".repeat(500),
  workspace: { ...base.workspace, name: "🏢".repeat(1000) },
  issue: { ...base.issue, title: "漢🚀".repeat(2500) },
  commentHtml: `<p>${"💬".repeat(1000)}</p>`,
});
const bytes = new TextEncoder().encode(JSON.stringify({ to: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]", ...huge })).length;
assert.ok(bytes < 4096, `${bytes} bytes`);
assert.ok(huge.body.split("\n")[0]!.endsWith("…"), "the title is cut");
assert.ok(huge.subtitle.endsWith("…"));
assert.ok(huge.title.endsWith(" commented on KUMO-61"));

console.log("pushMessage: all passed");
