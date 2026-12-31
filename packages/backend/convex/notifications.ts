/**
 * Notification system.
 *
 * Provides queries for listing and counting notifications, and mutations
 * for marking one notification, one issue's or all of them as read.
 * Notifications are created by other modules (issues, comments, activities)
 * through insertNotification.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { withWorkspaceAccess, getAuthenticatedUser, resolveAvatarUrl } from "./lib/auth";
import { firstLine } from "./lib/pushMessage";
import { issueVisibility, phoneWorkspaces } from "./lib/visibility";

/**
 * The kinds of notification that push:
 * assignments, mentions, comments, and "updated" only for a status change or
 * a Team move. The app badge and switcher counts use the same rule.
 */
export function pushes(notification: Pick<Doc<"notifications">, "type" | "data">): boolean {
  switch (notification.type) {
    case "assigned":
    case "mentioned":
    case "commented":
      return true;
    case "subscribed":
      return notification.data?.field === "status" || notification.data?.field === "team";
    default:
      return false;
  }
}

// ─── Queries ──────────────────────────────────────────────────────────────

/** How many notifications about something the reader can see `list` gives. */
const LISTED = 50;
/** How many it adds, read and unread each, about issues that are deleted or out of reach. */
const LISTED_UNAVAILABLE = 10;
/** shortcut: how many it reads to find them, raise when more than that are about issues out of reach. */
const LIST_READ = 500;

/**
 * List the current user's notifications for a workspace, newest first, or only
 * the unread ones. Includes actor user data, issue title and, for a comment or
 * a mention, the comment's first line. An issue the user can no longer see
 * reads the same as a deleted one, and doesn't count towards the 50 this stops
 * at: only the newest few of those are given. Read straight from an index for
 * that workspace.
 */
export const list = query({
  args: { workspaceId: v.id("workspaces"), unreadOnly: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);
    const isVisible = issueVisibility(ctx, user, role, { includeArchived: true });

    const newestFirst = (args.unreadOnly
      ? ctx.db
          .query("notifications")
          .withIndex("by_user_workspace_read", (q) =>
            q.eq("userId", user._id).eq("workspaceId", args.workspaceId).eq("read", false),
          )
      : ctx.db
          .query("notifications")
          .withIndex("by_user_workspace", (q) =>
            q.eq("userId", user._id).eq("workspaceId", args.workspaceId),
          )
    ).order("desc");

    const rows: { notification: Doc<"notifications">; issue: Doc<"issues"> | null }[] = [];
    let scanned = 0;
    let available = 0;
    // Counted apart, so read ones never keep an unread one off the list.
    const unavailable = { read: 0, unread: 0 };
    for await (const notification of newestFirst) {
      const found = notification.issueId && (await ctx.db.get(notification.issueId));
      const issue = found && (await isVisible(found)) ? found : null;
      if (issue || !notification.issueId) {
        available += 1;
        rows.push({ notification, issue });
      } else if (++unavailable[notification.read ? "read" : "unread"] <= LISTED_UNAVAILABLE) {
        rows.push({ notification, issue });
      }
      scanned += 1;
      if (available === LISTED || scanned === LIST_READ) break;
    }

    const enriched = await Promise.all(
      rows.map(async ({ notification, issue }) => {
        // Actor info
        const actor = await ctx.db.get(notification.actorId);

        const commentId = issue && ctx.db.normalizeId("comments", String(notification.data?.commentId ?? ""));
        const comment = commentId && (await ctx.db.get(commentId));

        return {
          ...notification,
          snippet: comment && comment.issueId === issue?._id ? firstLine(comment.body) : null,
          actor: actor
            ? {
                _id: actor._id,
                name: actor.name,
                email: actor.email,
                avatarUrl: await resolveAvatarUrl(ctx, actor),
              }
            : null,
          issueTitle: issue?.title ?? null,
          issueIdentifier: issue?.identifier ?? null,
        };
      }),
    );

    return enriched;
  },
});

/**
 * Get the count of unread notifications for the current user in a workspace.
 */
export const getUnreadCount = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId);

    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) =>
        q.eq("userId", user._id).eq("read", false),
      )
      .collect();

    // Filter to this workspace
    const count = unread.filter(
      (n) => n.workspaceId === args.workspaceId,
    ).length;

    return { count };
  },
});

/**
 * Unread counts for the app badge and the workspace switcher: only
 * kinds that push, only in workspaces the person can open on the phone.
 * `total` leaves out muted workspaces; `byWorkspace` keeps them.
 */
export const getUnreadCounts = query({
  args: {},
  handler: async (ctx) => {
    if (!(await ctx.auth.getUserIdentity())) return { total: 0, byWorkspace: {} };
    return await unreadCounts(ctx, await getAuthenticatedUser(ctx));
  },
});

/** `getUnreadCounts` for a given user; the push sender's `badge` is its `total`. */
export async function unreadCounts(ctx: QueryCtx, user: Doc<"users">) {
  const openable = new Set((await phoneWorkspaces(ctx, user)).map((w) => w._id));
  const muted = new Set(user.mutedWorkspaceIds ?? []);
  const unread = await ctx.db
    .query("notifications")
    .withIndex("by_user_read", (q) => q.eq("userId", user._id).eq("read", false))
    .collect();

  const byWorkspace: Record<Id<"workspaces">, number> = {};
  let total = 0;
  for (const n of unread) {
    if (!openable.has(n.workspaceId) || !pushes(n)) continue;
    byWorkspace[n.workspaceId] = (byWorkspace[n.workspaceId] ?? 0) + 1;
    if (!muted.has(n.workspaceId)) total++;
  }
  return { total, byWorkspace };
}

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Mark all of the current user's unread notifications for an issue read, when
 * they open it anywhere in the app.
 */
export const markReadForIssue = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_issue_read", (q) =>
        q.eq("userId", user._id).eq("issueId", args.issueId).eq("read", false),
      )
      .collect();
    for (const n of unread) await ctx.db.patch(n._id, { read: true });
    return { updated: unread.length };
  },
});

/**
 * Mark a single notification as read.
 */
export const markAsRead = mutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    const notification = await ctx.db.get(args.notificationId);
    if (!notification) {
      throw new ConvexError("Notification not found");
    }

    // Ensure the notification belongs to the current user
    if (notification.userId !== user._id) {
      throw new ConvexError("Access denied");
    }

    await ctx.db.patch(args.notificationId, { read: true });

    return args.notificationId;
  },
});

/**
 * Mark all notifications as read for the current user in a workspace.
 */
export const markAllAsRead = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId);

    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_read", (q) =>
        q.eq("userId", user._id).eq("read", false),
      )
      .collect();

    // Filter to this workspace and mark all as read
    const workspaceUnread = unread.filter(
      (n) => n.workspaceId === args.workspaceId,
    );

    await Promise.all(
      workspaceUnread.map((n) => ctx.db.patch(n._id, { read: true })),
    );

    return { updated: workspaceUnread.length };
  },
});
