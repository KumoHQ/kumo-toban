/**
 * Run with: bun packages/backend/convex/push.test.ts
 * Push notifications through Expo:
 * what pushes, to whom, the message, enhanced push security, and token cleanup.
 * The message builder's own tests are in lib/pushMessage.test.ts.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

// Expo's API, stubbed: each request is recorded and answered by `reply`.
type ExpoRequest = { url: string; headers: Record<string, string>; body: any };
const requests: ExpoRequest[] = [];
const okTickets = (req: ExpoRequest) =>
  req.url.endsWith("/send") ? { data: req.body.map((_: unknown, i: number) => ({ status: "ok", id: `ticket-${i}` })) } : { data: {} };
let reply = okTickets;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = { url: String(input), headers: Object.fromEntries(new Headers(init?.headers)), body: JSON.parse(String(init?.body)) };
  requests.push(req);
  return Response.json(reply(req));
}) as typeof fetch;

// Receipts are checked 15 minutes later: hold timers that long, and fire them by hand.
const realSetTimeout = globalThis.setTimeout;
const later: (() => void)[] = [];
globalThis.setTimeout = ((callback: () => void, ms?: number) => {
  if ((ms ?? 0) >= 60_000) return later.push(callback);
  return realSetTimeout(callback, ms);
}) as typeof setTimeout;

const PHONE = "ExponentPushToken[my-phone]";

async function setup() {
  requests.length = 0;
  later.length = 0;
  reply = okTickets;
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const actor = await ctx.db.insert("users", { name: "Omar", email: "omar@test.dev", platformRole: "client" });
    const me = await ctx.db.insert("users", { name: "me", email: "me@test.dev", platformRole: "client" });
    const workspaceId = await ctx.db.insert("workspaces", { name: "Acme", slug: "acme", prefix: "KUMO", ownerId: actor });
    await ctx.db.insert("workspaceMembers", { workspaceId, userId: actor, role: "admin" });
    await ctx.db.insert("workspaceMembers", { workspaceId, userId: me, role: "member" });
    const team = async (name: string, states: string[]) => {
      const teamId = await ctx.db.insert("teams", { workspaceId, name, identifier: name.toUpperCase(), isPrivate: false, issueCounter: 99 });
      for (const [position, state] of states.entries()) {
        await ctx.db.insert("workflowStates", {
          teamId, workspaceId, name: state, color: "#000", type: position === 0 ? "unstarted" : "started", position, isDefault: position === 0,
        });
      }
      return teamId;
    };
    const devTeam = await team("Dev", ["Todo", "In Dev"]);
    const qaTeam = await team("QA", ["Testing"]);
    const issueId = await ctx.db.insert("issues", {
      workspaceId, teamId: devTeam, number: 61, identifier: "KUMO-61", title: "Push notifications",
      status: "Todo", priority: "none", sortOrder: 1, creatorId: actor,
    });
    await ctx.db.insert("issueSubscriptions", { issueId, userId: me });
    return { actor, me, workspaceId, devTeam, qaTeam, issueId };
  });
  const asMe = t.withIdentity({ email: "me@test.dev" });
  const asActor = t.withIdentity({ email: "omar@test.dev" });
  await asMe.mutation(api.push.registerToken, { token: PHONE, platform: "android" });
  return {
    t, ids, asMe, asActor,
    /** Runs what the mutations scheduled (the sends, not the 15-minute receipt checks). */
    settle: () => t.finishAllScheduledFunctions(() => {}),
    tokens: async () => (await t.run((ctx) => ctx.db.query("pushTokens").collect())).map((row) => row.token).sort(),
    scheduled: async (name: string) =>
      (await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).filter((job) => job.name === name),
    sends: () => requests.filter((req) => req.url === "https://exp.host/--/api/v2/push/send"),
    /** A status-change notification for me, sent straight to the push sender. */
    pushStatusChange: async () => {
      const notificationId = await t.run((ctx) =>
        ctx.db.insert("notifications", {
          userId: ids.me, actorId: ids.actor, workspaceId: ids.workspaceId, issueId: ids.issueId,
          type: "subscribed", data: { field: "status" }, read: false,
        }),
      );
      await t.action(internal.push.sendForNotifications, { notificationIds: [notificationId] });
    },
  };
}

const messages = (s: Awaited<ReturnType<typeof setup>>) => s.sends().flatMap((req) => req.body);

// A non-status "updated" doesn't push; a status change does, with the whole message.
{
  const s = await setup();
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, priority: "high" });
  await s.settle();
  assert.deepEqual(await s.scheduled("push:sendForNotifications"), [], "priority: nothing scheduled");
  assert.equal(s.sends().length, 0, "priority: nothing sent");

  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  await s.settle();
  assert.equal((await s.scheduled("push:sendForNotifications")).length, 1, "status: one send scheduled");
  const notificationId = (await s.t.run((ctx) => ctx.db.query("notifications").collect())).find((n) => n.data?.field === "status")!._id;
  assert.deepEqual(messages(s), [
    {
      to: PHONE,
      title: "KUMO-61 moved to In Dev",
      subtitle: "Acme",
      body: "Push notifications",
      badge: 1, // the unread status change; the priority one doesn't count
      sound: "default",
      priority: "high",
      threadId: s.ids.issueId,
      channelId: "status",
      data: { url: "/acme/issue/KUMO-61", workspaceId: s.ids.workspaceId, issueId: s.ids.issueId, notificationId },
    },
  ]);
  assert.equal(s.sends()[0]!.headers.authorization, undefined, "no Bearer header without EXPO_ACCESS_TOKEN");
}

// A Team move counts as a status change. A bulk move fills the Inbox but schedules no push (Convex
// allows 1000 scheduled functions per mutation). bulkUpdate tells no follower, only whoever now has the issue
// (workflowRoles.test.ts).
{
  const s = await setup();
  const notifications = async () => (await s.t.run((ctx) => ctx.db.query("notifications").collect())).length;
  await s.asActor.mutation(api.issues.moveToTeam, { issueId: s.ids.issueId, targetTeamId: s.ids.qaTeam });
  await s.settle();
  assert.deepEqual(messages(s).map((m) => [m.title, m.channelId]), [["KUMO-61 moved to Team QA", "status"]]);
  assert.equal(await notifications(), 1);

  await s.asActor.mutation(api.issues.bulkMoveToTeam, { issueIds: [s.ids.issueId], targetTeamId: s.ids.devTeam });
  assert.equal(await notifications(), 2, "a bulk move still notifies the follower in the Inbox");
  assert.equal((await s.scheduled("push:sendForNotifications")).length, 1, "but schedules no push");

  await s.asActor.mutation(api.issues.bulkUpdate, { issueIds: [s.ids.issueId], status: "In Dev" });
  assert.equal(await notifications(), 2, "bulkUpdate tells no follower");
  await s.settle();
  assert.equal(messages(s).length, 1, "only the single move pushed");
}

// Comments, mentions and Roles: their titles, channels, the comment's first line and where it opens.
{
  const s = await setup();
  const commentId = await s.asActor.mutation(api.comments.create, {
    issueId: s.ids.issueId, body: "<h2>Ready</h2><p><strong>Looks</strong> good</p>",
  });
  await s.settle();
  const mention = `<span data-type="mention" data-id="${s.ids.me}" data-label="me">@me</span>`;
  await s.asActor.mutation(api.comments.create, { issueId: s.ids.issueId, body: `<p>${mention} can you check?</p>` });
  await s.settle();
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, qaId: s.ids.me, designerId: s.ids.me });
  await s.settle();
  const [commented, mentioned, assigned] = messages(s);
  assert.equal(commented.title, "Omar commented on KUMO-61");
  assert.equal(commented.body, "Push notifications\nReady");
  assert.equal(commented.channelId, "comments");
  assert.equal(commented.data.commentId, commentId, "a comment push opens at the comment");
  assert.equal(mentioned.title, "Omar mentioned you on KUMO-61");
  assert.equal(mentioned.body, "Push notifications\n@me can you check?");
  assert.equal(mentioned.channelId, "mentions");
  assert.equal(assigned.title, "Omar assigned you as Designer and QA on KUMO-61");
  assert.equal(assigned.body, "Push notifications");
  assert.equal(assigned.channelId, "assignments");
  assert.equal(assigned.data.commentId, undefined);
  assert.deepEqual(messages(s).map((m) => m.badge), [1, 2, 3], "the badge is the unread total when each push goes out");
}

// A popular issue: one send job per 25 pushes, so 250 followers with a phone stay well under Convex's
// 1000 scheduled functions per mutation, which would roll the comment back. Each still gets one push.
{
  const s = await setup();
  const phones = await s.t.run(async (ctx) => {
    const tokens = [PHONE];
    for (let i = 0; i < 249; i++) {
      const userId = await ctx.db.insert("users", { name: `follower ${i}`, email: `f${i}@test.dev`, platformRole: "client" });
      await ctx.db.insert("workspaceMembers", { workspaceId: s.ids.workspaceId, userId, role: "member" });
      await ctx.db.insert("issueSubscriptions", { issueId: s.ids.issueId, userId });
      const token = `ExponentPushToken[follower-${i}]`;
      await ctx.db.insert("pushTokens", { userId, token, platform: "ios", updatedAt: 0 });
      tokens.push(token);
    }
    return tokens.sort();
  });
  await s.asActor.mutation(api.comments.create, { issueId: s.ids.issueId, body: "<p>hi all</p>" });
  assert.equal((await s.scheduled("push:sendForNotifications")).length, 10, "250 pushes, 10 send jobs");
  await s.settle();
  assert.deepEqual(messages(s).map((m) => m.to).sort(), phones, "each follower's phone, once");
}

// The person who made the change gets nothing, even with a phone.
{
  const s = await setup();
  await s.asActor.mutation(api.push.registerToken, { token: "ExpoPushToken[omar-phone]", platform: "ios" });
  await s.t.run((ctx) => ctx.db.insert("issueSubscriptions", { issueId: s.ids.issueId, userId: s.ids.actor }));
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  await s.asActor.mutation(api.comments.create, { issueId: s.ids.issueId, body: "<p>hi</p>" });
  await s.settle();
  assert.deepEqual(messages(s).map((m) => m.to), [PHONE, PHONE], "only the follower's phone, never the actor's");
}

// A muted workspace doesn't push; the Inbox still fills.
{
  const s = await setup();
  await s.asMe.mutation(api.workspaces.setMuted, { workspaceId: s.ids.workspaceId, muted: true });
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  await s.asActor.mutation(api.comments.create, { issueId: s.ids.issueId, body: "<p>hi</p>" });
  await s.settle();
  assert.equal(s.sends().length, 0, "muted: nothing sent");
  assert.equal((await s.t.run((ctx) => ctx.db.query("notifications").collect())).length, 2, "the notifications are still there");
}

// Only issues the person can still open push: not after removal from the workspace, not on a
// private Team they aren't in, not when archived. Their notification rows stay as before.
{
  const s = await setup();
  await s.pushStatusChange();
  assert.equal(s.sends().length, 1, "control: a visible issue pushes");

  await s.t.run(async (ctx) => {
    const membership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace_user", (q) => q.eq("workspaceId", s.ids.workspaceId).eq("userId", s.ids.me))
      .unique();
    await ctx.db.delete(membership!._id);
  });
  await s.asActor.mutation(api.comments.create, { issueId: s.ids.issueId, body: "<p>secret plans</p>" });
  await s.settle();
  assert.equal(s.sends().length, 1, "a removed member still follows the issue but gets no push");
}
{
  const s = await setup();
  await s.t.run((ctx) => ctx.db.patch(s.ids.devTeam, { isPrivate: true }));
  await s.pushStatusChange();
  assert.equal(s.sends().length, 0, "a private Team you aren't in: no push");
  await s.t.run((ctx) => ctx.db.insert("teamMembers", { teamId: s.ids.devTeam, userId: s.ids.me }));
  await s.pushStatusChange();
  assert.equal(s.sends().length, 1, "once in the Team, it pushes");

  await s.t.run((ctx) => ctx.db.patch(s.ids.issueId, { isArchived: true }));
  await s.pushStatusChange();
  assert.equal(s.sends().length, 1, "an archived issue: no push");
}

// Enhanced push security: the Bearer header on every Expo request, when EXPO_ACCESS_TOKEN is set.
{
  const s = await setup();
  process.env.EXPO_ACCESS_TOKEN = "test-access-token";
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  await s.settle();
  later.shift()!();
  await s.settle();
  delete process.env.EXPO_ACCESS_TOKEN;
  assert.deepEqual(requests.map((req) => req.url.split("/").pop()), ["send", "getReceipts"]);
  for (const req of requests) assert.equal(req.headers.authorization, "Bearer test-access-token", `Bearer on ${req.url}`);
}

// DeviceNotRegistered on the ticket deletes that token at once; the other phone keeps its token.
{
  const s = await setup();
  await s.asMe.mutation(api.push.registerToken, { token: "ExponentPushToken[old-phone]", platform: "ios" });
  reply = (req) => ({
    data: req.body.map((m: { to: string }) =>
      m.to === PHONE
        ? { status: "ok", id: "ticket-ok" }
        : { status: "error", message: `"${m.to}" is not a registered push notification recipient`, details: { error: "DeviceNotRegistered" } },
    ),
  });
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  await s.settle();
  assert.equal(messages(s).length, 2, "one message per token");
  assert.deepEqual(await s.tokens(), [PHONE], "the unregistered phone's token is gone");
  const [check] = await s.scheduled("push:checkReceipts");
  assert.deepEqual(check?.args[0].tickets, [{ id: "ticket-ok", token: PHONE }], "only ok tickets get a receipt check");
  assert.equal(Math.round((check!.scheduledTime - check!._creationTime) / 60_000), 15, "15 minutes later");
}

// DeviceNotRegistered on the receipt, 15 minutes later, deletes the token too.
{
  const s = await setup();
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  await s.settle();
  assert.deepEqual(await s.tokens(), [PHONE]);
  reply = () => ({ data: { "ticket-0": { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } } } });
  assert.equal(later.length, 1, "the receipt check waits 15 minutes");
  later.shift()!();
  await s.settle();
  assert.deepEqual(requests[requests.length - 1]?.body, { ids: ["ticket-0"] });
  assert.deepEqual(await s.tokens(), [], "the receipt's DeviceNotRegistered deletes the token");
}

// A phone that registered again within the 15 minutes keeps its token, whatever the old receipt says.
{
  const s = await setup();
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  await s.settle();
  await new Promise((resolve) => realSetTimeout(resolve, 5));
  await s.asMe.mutation(api.push.registerToken, { token: PHONE, platform: "android" });
  reply = () => ({ data: { "ticket-0": { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } } } });
  later.shift()!();
  await s.settle();
  assert.deepEqual(await s.tokens(), [PHONE], "re-registered after the send: kept");
}

// A failed batch doesn't drop the receipt checks of the batches already sent.
{
  const s = await setup();
  await s.t.run(async (ctx) => {
    for (let i = 0; i < 100; i++) {
      await ctx.db.insert("pushTokens", { userId: s.ids.me, token: `ExponentPushToken[extra-${i}]`, platform: "ios", updatedAt: 0 });
    }
  });
  reply = (req) => {
    if (s.sends().length > 1) throw new Error("network down");
    return okTickets(req);
  };
  await s.asActor.mutation(api.issues.update, { issueId: s.ids.issueId, status: "In Dev" });
  await s.settle();
  assert.deepEqual(s.sends().map((req) => req.body.length), [100, 1], "two batches, at most 100 each");
  const [check] = await s.scheduled("push:checkReceipts");
  assert.equal(check?.args[0].tickets.length, 100, "the first batch's receipts are still checked");
}

// Tokens: upsert by token (a shared phone moves to whoever signed in last), unregister only your own.
{
  const s = await setup();
  await s.asActor.mutation(api.push.registerToken, { token: PHONE, platform: "android" });
  const rows = await s.t.run((ctx) => ctx.db.query("pushTokens").collect());
  assert.deepEqual(rows.map((r) => r.userId), [s.ids.actor], "one row, now the actor's");
  await s.asMe.mutation(api.push.unregisterToken, { token: PHONE });
  assert.deepEqual(await s.tokens(), [PHONE], "someone else's token stays");
  await s.asActor.mutation(api.push.unregisterToken, { token: PHONE });
  assert.deepEqual(await s.tokens(), [], "your own token goes");
  await assert.rejects(s.asMe.mutation(api.push.registerToken, { token: "not-a-token", platform: "ios" }), /Not an Expo push token/);
  await assert.rejects(s.t.mutation(api.push.registerToken, { token: PHONE, platform: "ios" }), /Not authenticated/);
}

globalThis.fetch = realFetch;
globalThis.setTimeout = realSetTimeout;
console.log("push.test.ts: all passed");
