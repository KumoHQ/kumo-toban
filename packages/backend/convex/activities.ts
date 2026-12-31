/**
 * Activity log and notification helpers.
 *
 * Provides reusable helpers for logging field changes, general activities,
 * and notifying issue subscribers. Also exposes a query for listing
 * activities on a given issue.
 */

import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { withWorkspaceAccess, resolveAvatarUrl, canAccessWorkspace } from "./lib/auth";
import { extractMentionedUserIds } from "./lib/mentions";
import { holderOf, ROLE_FIELDS, type RoleField } from "./lib/roles";
import { visibleIssueOrThrow } from "./lib/visibility";
import { pushes } from "./notifications";

// ─── Exported Helpers (used by issues.ts, comments.ts, issueRelations.ts) ──

/**
 * Log a field-level change on an issue.
 * Only inserts a record when `oldValue !== newValue`.
 */
export async function logFieldChange(
  ctx: MutationCtx,
  issueId: Id<"issues">,
  workspaceId: Id<"workspaces">,
  actorId: Id<"users">,
  field: string,
  oldValue: string | undefined | null,
  newValue: string | undefined | null,
): Promise<void> {
  const oldStr = oldValue ?? undefined;
  const newStr = newValue ?? undefined;

  if (oldStr === newStr) return;

  await ctx.db.insert("activities", {
    issueId,
    workspaceId,
    actorId,
    type: "updated",
    field,
    oldValue: oldStr,
    newValue: newStr,
  });
}

/**
 * Log a non-field activity (created, commented, relation_added, etc.).
 */
export async function logActivity(
  ctx: MutationCtx,
  issueId: Id<"issues">,
  workspaceId: Id<"workspaces">,
  actorId: Id<"users">,
  type: "created" | "updated" | "commented" | "relation_added" | "relation_removed" | "moved",
): Promise<void> {
  await ctx.db.insert("activities", {
    issueId,
    workspaceId,
    actorId,
    type,
  });
}

/** `push: false` fills the Inbox without pushing (bulk moves and updates). */
type NotifyOptions = { push?: boolean };

/**
 * Notifications per push job: Convex allows 1000 scheduled functions per mutation, and a job sends
 * its ids one by one, so 25 stays inside the 10-minute action limit even at Expo's 10 s timeout each.
 */
const PUSHES_PER_JOB = 25;

/**
 * The one way to create a notification, so
 * every notification also reaches the push sender. The person who made the
 * change is never notified. A loop over many people passes a `queue`, which
 * collects the pushes for `schedulePushes`; without one, the push is scheduled
 * on its own.
 */
export async function insertNotification(
  ctx: MutationCtx,
  row: Omit<Doc<"notifications">, "_id" | "_creationTime" | "read">,
  { push = true, queue }: NotifyOptions & { queue?: Id<"notifications">[] } = {},
): Promise<void> {
  if (row.userId === row.actorId) return;
  const notificationId = await ctx.db.insert("notifications", { ...row, read: false });
  // Kinds that push, to people with a phone; the sender checks everything again.
  if (!push || !pushes(row)) return;
  const hasPhone = await ctx.db
    .query("pushTokens")
    .withIndex("by_user", (q) => q.eq("userId", row.userId))
    .first();
  if (!hasPhone) return;
  if (queue) queue.push(notificationId);
  else await ctx.scheduler.runAfter(0, internal.push.sendForNotifications, { notificationIds: [notificationId] });
}

/** Sends the pushes a loop queued with `insertNotification`, PUSHES_PER_JOB per job. */
async function schedulePushes(ctx: MutationCtx, queue: Id<"notifications">[]): Promise<void> {
  for (let i = 0; i < queue.length; i += PUSHES_PER_JOB) {
    await ctx.scheduler.runAfter(0, internal.push.sendForNotifications, { notificationIds: queue.slice(i, i + PUSHES_PER_JOB) });
  }
}

/**
 * Notify all subscribers of an issue, except the actor who triggered the event
 * and anyone in `except` (already notified another way for the same event).
 *
 * Creates one notification per subscriber with the given type, and schedules
 * their pushes with any the caller already put in `queue`.
 */
async function notifySubscribers(
  ctx: MutationCtx,
  issueId: Id<"issues">,
  workspaceId: Id<"workspaces">,
  actorId: Id<"users">,
  type: Doc<"notifications">["type"],
  {
    data, except = [], push, queue = [],
  }: { data?: Record<string, unknown>; except?: Id<"users">[]; queue?: Id<"notifications">[] } & NotifyOptions = {},
): Promise<void> {
  const subscriptions = await ctx.db
    .query("issueSubscriptions")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .collect();

  for (const sub of subscriptions) {
    if (except.includes(sub.userId)) continue;
    await insertNotification(ctx, { userId: sub.userId, workspaceId, type, issueId, actorId, data }, { push, queue });
  }
  await schedulePushes(ctx, queue);
}

// Bookkeeping, not edits a follower needs to hear about.
const QUIET_FIELDS = new Set(["updatedAt", "agentThreadId", "sortOrder"]);

/** Each Team's Workflow states, kept across a bulk move so they are read once. */
type StatesByTeam = Map<Id<"teams">, Doc<"workflowStates">[]>;

/** The person who has `issue` now, if anyone (lib/roles.ts). */
async function currentHolder(ctx: MutationCtx, issue: Doc<"issues">, statesByTeam: StatesByTeam): Promise<Id<"users"> | undefined> {
  let states = statesByTeam.get(issue.teamId);
  if (!states) {
    states = await ctx.db.query("workflowStates").withIndex("by_team", (q) => q.eq("teamId", issue.teamId)).collect();
    statesByTeam.set(issue.teamId, states);
  }
  return holderOf(issue, states.find((s) => s.name === issue.status))?.userId;
}

/**
 * Notify followers that fields changed, recording one in `data.field`: "status"
 * when the status is among them, else the first one listed. So a status change
 * can be told apart from other edits. Pass only fields whose
 * value actually changed. Team moves pass "team", which the push sender must
 * treat as a status change.
 *
 * `before` and `after` are the issue around the change. When it passes the
 * issue to someone else, their notification also has `data.handed`, and they
 * get it whether or not they follow the issue. `followers: false` tells only them.
 */
export async function notifyUpdated(
  ctx: MutationCtx,
  before: Doc<"issues">,
  after: Doc<"issues">,
  actorId: Id<"users">,
  changedFields: string[],
  except: Id<"users">[] = [],
  { push, statesByTeam = new Map(), followers = true }: NotifyOptions & { statesByTeam?: StatesByTeam; followers?: boolean } = {},
): Promise<void> {
  const fields = changedFields.filter((f) => !QUIET_FIELDS.has(f));
  if (fields.length === 0) return;
  const field = fields.includes("status") ? "status" : fields[0];
  const { _id: issueId, workspaceId } = before;
  const queue: Id<"notifications">[] = [];

  const holder = await currentHolder(ctx, after, statesByTeam);
  if (holder && !except.includes(holder) && holder !== (await currentHolder(ctx, before, statesByTeam))) {
    await insertNotification(
      ctx,
      { userId: holder, workspaceId, type: "subscribed", issueId, actorId, data: { field, handed: true } },
      { push, queue },
    );
    except = [...except, holder];
  }
  if (followers) await notifySubscribers(ctx, issueId, workspaceId, actorId, "subscribed", { data: { field }, except, push, queue });
  else await schedulePushes(ctx, queue);
}

/**
 * Notify and subscribe the people newly given a Role on an issue (web, MCP and
 * API alike), each once, with `data.roles` listing the Roles they were given
 * (e.g. ["designer", "qa"]). The legacy `assigneeId` has no Role, so someone
 * given only that gets no `data`. Returns who was notified, so the "updated"
 * fan-out can skip them.
 */
export async function notifyAssigned(
  ctx: MutationCtx,
  issueId: Id<"issues">,
  workspaceId: Id<"workspaces">,
  actorId: Id<"users">,
  newHolders: Partial<Record<RoleField | "assigneeId", Id<"users"> | null>>,
  options?: NotifyOptions,
): Promise<Id<"users">[]> {
  const rolesOf = new Map<Id<"users">, string[]>();
  const add = (userId: Id<"users"> | null | undefined, role?: string) => {
    if (!userId || userId === actorId) return;
    rolesOf.set(userId, [...(rolesOf.get(userId) ?? []), ...(role ? [role] : [])]);
  };
  add(newHolders.assigneeId);
  for (const [role, field] of ROLE_FIELDS) add(newHolders[field], role);
  for (const [userId, roles] of rolesOf) {
    await insertNotification(
      ctx,
      { userId, workspaceId, type: "assigned", issueId, actorId, ...(roles.length > 0 && { data: { roles } }) },
      options,
    );
    await ensureSubscription(ctx, issueId, userId);
  }
  return [...rolesOf.keys()];
}

/**
 * Notify about a new comment. Each mentioned member follows the issue first and
 * gets one "mentioned" notification, which replaces their "commented" one;
 * every other follower gets "commented". Mentions of people who
 * can't see the workspace are ignored. Both kinds record `data.commentId`, so
 * the phone opens the issue at that comment.
 */
export async function notifyComment(
  ctx: MutationCtx,
  issueId: Id<"issues">,
  workspaceId: Id<"workspaces">,
  actorId: Id<"users">,
  body: string,
  commentId: Id<"comments">,
): Promise<void> {
  const mentioned: Id<"users">[] = [];
  for (const raw of new Set(extractMentionedUserIds(body))) {
    const userId = ctx.db.normalizeId("users", raw);
    if (userId && userId !== actorId && (await canAccessWorkspace(ctx, userId, workspaceId))) {
      mentioned.push(userId);
    }
  }
  for (const userId of mentioned) await ensureSubscription(ctx, issueId, userId);
  const queue: Id<"notifications">[] = [];
  for (const userId of mentioned) {
    await insertNotification(ctx, { userId, workspaceId, type: "mentioned", issueId, actorId, data: { commentId } }, { queue });
  }
  await notifySubscribers(ctx, issueId, workspaceId, actorId, "commented", { data: { commentId }, except: mentioned, queue });
}

/** Deletes every notification row that points at a deleted comment (`data.commentId`). */
export async function deleteCommentNotifications(
  ctx: MutationCtx,
  comment: Pick<Doc<"comments">, "_id" | "issueId">,
): Promise<void> {
  const rows = await ctx.db
    .query("notifications")
    .withIndex("by_issue", (q) => q.eq("issueId", comment.issueId))
    .collect();
  for (const row of rows) if (row.data?.commentId === comment._id) await ctx.db.delete(row._id);
}

/** Deletes every notification about an issue that is being deleted, so none stays unread for good. */
export async function deleteIssueNotifications(ctx: MutationCtx, issueId: Id<"issues">): Promise<void> {
  const rows = await ctx.db
    .query("notifications")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .collect();
  await Promise.all(rows.map((row) => ctx.db.delete(row._id)));
}

/**
 * Ensure a user is subscribed to an issue. Idempotent.
 */
export async function ensureSubscription(
  ctx: MutationCtx,
  issueId: Id<"issues">,
  userId: Id<"users">,
): Promise<void> {
  const existing = await ctx.db
    .query("issueSubscriptions")
    .withIndex("by_issue_user", (q) =>
      q.eq("issueId", issueId).eq("userId", userId),
    )
    .unique();

  if (!existing) {
    await ctx.db.insert("issueSubscriptions", { issueId, userId });
  }
}

// ─── Queries ──────────────────────────────────────────────────────────────

/** An issue's activities, oldest first, each with its actor. */
async function activitiesWithActors(
  ctx: QueryCtx,
  issueId: Id<"issues">,
  { visibleOnly = false }: { visibleOnly?: boolean } = {},
) {
  if (visibleOnly) {
    // Private Team and Project rules too.
    await visibleIssueOrThrow(ctx, issueId);
  } else {
    const issue = await ctx.db.get(issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }
    await withWorkspaceAccess(ctx, issue.workspaceId);
  }

  const activities = await ctx.db
    .query("activities")
    .withIndex("by_issue", (q) => q.eq("issueId", issueId))
    .collect();

  return await Promise.all(
    activities.map(async (activity) => {
      const actor = await ctx.db.get(activity.actorId);
      return {
        ...activity,
        actor: actor
          ? {
              _id: actor._id,
              name: actor.name,
              email: actor.email,
              avatarUrl: await resolveAvatarUrl(ctx, actor),
            }
          : null,
      };
    }),
  );
}

/**
 * List all activities for an issue, ordered by creation time.
 * Joins with actor user data.
 */
export const listByIssue = query({
  args: { issueId: v.id("issues") },
  handler: (ctx, args) => activitiesWithActors(ctx, args.issueId),
});

/**
 * The phone's History: listByIssue
 * without `oldValue`/`newValue` on description edits, which hold the full
 * old and new HTML the History never shows.
 */
export const listHistory = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) =>
    (await activitiesWithActors(ctx, args.issueId, { visibleOnly: true })).map((activity): typeof activity => {
      if (activity.field !== "description") return activity;
      const { oldValue: _old, newValue: _new, ...rest } = activity;
      return rest;
    }),
});
