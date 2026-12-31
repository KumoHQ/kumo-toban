/**
 * Push notifications to phones through Expo Push Service.
 *
 * Each phone registers its Expo push token after sign-in and unregisters it on
 * sign-out. `insertNotification` schedules `sendForNotifications` for kinds that
 * push, up to 100 notifications per job; it sends one message per token, deletes
 * tokens Expo reports as `DeviceNotRegistered`, and checks the receipts 15
 * minutes later for more.
 */

import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery, mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import type { ActionCtx } from "./_generated/server";
import { getAuthenticatedUser, workspaceRoleFor } from "./lib/auth";
import { pushMessage } from "./lib/pushMessage";
import { issueVisibility, phoneWorkspaces } from "./lib/visibility";
import { pushes, unreadCounts } from "./notifications";

const EXPO_PUSH_API = "https://exp.host/--/api/v2/push";
/** Expo's limit per send request. */
const BATCH_SIZE = 100;
/** Expo: "We recommend checking push receipts 15 minutes after sending". */
const RECEIPT_DELAY_MS = 15 * 60 * 1000;

// ─── Tokens ───────────────────────────────────────────────────────────────

/** This phone's token for the signed-in person. A phone shared by two accounts moves to the latest. */
export const registerToken = mutation({
  args: { token: v.string(), platform: v.union(v.literal("ios"), v.literal("android")) },
  handler: async (ctx, { token, platform }) => {
    const user = await getAuthenticatedUser(ctx);
    // One malformed token makes Expo reject the whole request it's in.
    if (token.length > 256 || !/^Expo(nent)?PushToken\[[^\]]+\]$/.test(token)) {
      throw new ConvexError("Not an Expo push token");
    }
    const row = { userId: user._id, token, platform, updatedAt: Date.now() };
    const existing = await ctx.db
      .query("pushTokens")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (existing) await ctx.db.patch(existing._id, row);
    else await ctx.db.insert("pushTokens", row);
  },
});

/** Sign-out: this phone stops getting the person's pushes. Only the caller's own token is removed. */
export const unregisterToken = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await getAuthenticatedUser(ctx);
    const existing = await ctx.db
      .query("pushTokens")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (existing?.userId === user._id) await ctx.db.delete(existing._id);
  },
});

/**
 * Tokens Expo reports as `DeviceNotRegistered`: stop sending to them until the phone registers
 * again. A token registered again since `sentAt` stays.
 */
export const deleteTokens = internalMutation({
  args: { tokens: v.array(v.string()), sentAt: v.number() },
  handler: async (ctx, { tokens, sentAt }) => {
    for (const token of tokens) {
      const existing = await ctx.db
        .query("pushTokens")
        .withIndex("by_token", (q) => q.eq("token", token))
        .unique();
      if (existing && existing.updatedAt <= sentAt) await ctx.db.delete(existing._id);
    }
  },
});

// ─── Sending ──────────────────────────────────────────────────────────────

/**
 * The message for a notification and the tokens to send it to, or null when it
 * doesn't push: gone or already read, a kind that doesn't push, a muted
 * workspace, the person's own change, no phone, or an issue the person can no
 * longer see (removed from the workspace, a private Team or Project, archived).
 */
export const prepare = internalQuery({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { notificationId }) => {
    const notification = await ctx.db.get(notificationId);
    if (!notification || notification.read || !pushes(notification) || !notification.issueId) return null;
    if (notification.userId === notification.actorId) return null;
    const user = await ctx.db.get(notification.userId);
    if (!user || user.mutedWorkspaceIds?.includes(notification.workspaceId)) return null;
    const tokens = await ctx.db
      .query("pushTokens")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const [issue, workspace, actor] = await Promise.all([
      ctx.db.get(notification.issueId),
      ctx.db.get(notification.workspaceId),
      ctx.db.get(notification.actorId),
    ]);
    if (tokens.length === 0 || !issue || !workspace || issue.isArchived) return null;
    // The lock screen shows the title and comment: only for issues the phone could open.
    if (!(await phoneWorkspaces(ctx, user)).some((w) => w._id === workspace._id)) return null;
    const role = await workspaceRoleFor(ctx, user, workspace._id);
    if (!role || !(await issueVisibility(ctx, user, role)(issue))) return null;

    const commentId = typeof notification.data?.commentId === "string" ? ctx.db.normalizeId("comments", notification.data.commentId) : null;
    const comment = commentId ? await ctx.db.get(commentId) : null;
    const team = notification.data?.field === "team" ? await ctx.db.get(issue.teamId) : null;
    const message = pushMessage({
      notification,
      actorName: actor?.name || "Someone",
      workspace,
      issue,
      teamName: team?.name,
      commentHtml: comment?.body,
      badge: (await unreadCounts(ctx, user)).total,
    });
    return { message, tokens: tokens.map((t) => t.token) };
  },
});

type Ticket = { status: "ok"; id: string } | { status: "error"; message?: string; details?: { error?: string } };
type Receipt = { status: "ok" } | { status: "error"; message?: string; details?: { error?: string } };

/**
 * POST to Expo Push, with the access token when enhanced push security is set up. Null when Expo
 * refused it; throws on a network error or after 10 s.
 */
async function expoPost<T>(path: "send" | "getReceipts", body: unknown): Promise<T | null> {
  const accessToken = process.env.EXPO_ACCESS_TOKEN;
  const response = await fetch(`${EXPO_PUSH_API}/${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    console.error(`Expo push ${path} failed (${response.status}): ${await response.text()}`);
    return null;
  }
  return ((await response.json()) as { data: T }).data;
}

/** Push each notification to each of its person's phones; one that fails doesn't stop the others. */
export const sendForNotifications = internalAction({
  args: { notificationIds: v.array(v.id("notifications")) },
  handler: async (ctx, { notificationIds }) => {
    for (const notificationId of notificationIds) {
      await sendForNotification(ctx, notificationId).catch((error: unknown) =>
        console.error(`Push for notification ${notificationId} failed: ${String(error)}`),
      );
    }
  },
});

/** Push one notification to each of the person's phones. */
async function sendForNotification(ctx: ActionCtx, notificationId: Id<"notifications">) {
  const prepared = await ctx.runQuery(internal.push.prepare, { notificationId });
  if (!prepared) return;
  const sentAt = Date.now();
  const gone: string[] = [];
  const pending: { id: string; token: string }[] = [];
  for (let i = 0; i < prepared.tokens.length; i += BATCH_SIZE) {
    const batch = prepared.tokens.slice(i, i + BATCH_SIZE);
    // shortcut: a failed request isn't retried (Convex runs actions at most once); add backoff if pushes go missing.
    const tickets = await expoPost<Ticket[]>("send", batch.map((to) => ({ to, ...prepared.message }))).catch(
      (error: unknown) => {
        // The batches already sent still get their receipts checked.
        console.error(`Expo push send failed: ${String(error)}`);
        return null;
      },
    );
    // Tickets come back in message order.
    tickets?.forEach((ticket, j) => {
      const token = batch[j]!;
      if (ticket.status === "ok") pending.push({ id: ticket.id, token });
      else if (ticket.details?.error === "DeviceNotRegistered") gone.push(token);
      else console.error(`Expo push ticket error: ${ticket.details?.error ?? ticket.message}`);
    });
  }
  if (gone.length > 0) await ctx.runMutation(internal.push.deleteTokens, { tokens: gone, sentAt });
  if (pending.length > 0) {
    await ctx.scheduler.runAfter(RECEIPT_DELAY_MS, internal.push.checkReceipts, { tickets: pending, sentAt });
  }
}

/** Expo's receipts for sent pushes: a phone Apple or Google reports as unregistered loses its token. */
export const checkReceipts = internalAction({
  // shortcut: getReceipts takes up to 1000 ids; one notification's tickets are one per phone, far fewer.
  args: { tickets: v.array(v.object({ id: v.string(), token: v.string() })), sentAt: v.number() },
  handler: async (ctx, { tickets, sentAt }) => {
    const receipts = await expoPost<Record<string, Receipt>>("getReceipts", { ids: tickets.map((t) => t.id) });
    if (!receipts) return;
    const gone = tickets.filter((t) => {
      const receipt = receipts[t.id];
      if (receipt?.status !== "error") return false;
      if (receipt.details?.error === "DeviceNotRegistered") return true;
      console.error(`Expo push receipt error: ${receipt.details?.error ?? receipt.message}`);
      return false;
    });
    if (gone.length > 0) await ctx.runMutation(internal.push.deleteTokens, { tokens: gone.map((t) => t.token), sentAt });
  },
});
