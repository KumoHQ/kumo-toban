/**
 * Following an issue (CONTEXT.md "Follower"): the current user follows or
 * unfollows it, and can ask whether they follow it. Followers get its comment
 * and update notifications.
 */

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { withWorkspaceAccess } from "./lib/auth";
import { canAccessProject, canAccessTeam } from "./lib/visibility";

// The current user and their subscription row, if they can see the issue:
// workspace access plus its private team and project rules.
async function subscriptionFor(ctx: QueryCtx, issueId: Id<"issues">) {
  const issue = await ctx.db.get(issueId);
  if (!issue) throw new ConvexError("Issue not found");
  const { user, role } = await withWorkspaceAccess(ctx, issue.workspaceId);
  const team = await ctx.db.get(issue.teamId);
  const project = issue.projectId ? await ctx.db.get(issue.projectId) : null;
  if (
    (team && !(await canAccessTeam(ctx, team, user._id, user.platformRole, role))) ||
    (project && !(await canAccessProject(ctx, project, user._id, user.platformRole, role)))
  ) {
    throw new ConvexError("Issue not found");
  }
  const subscription = await ctx.db
    .query("issueSubscriptions")
    .withIndex("by_issue_user", (q) => q.eq("issueId", issueId).eq("userId", user._id))
    .unique();
  return { user, subscription };
}

export const follow = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const { user, subscription } = await subscriptionFor(ctx, args.issueId);
    if (!subscription) await ctx.db.insert("issueSubscriptions", { issueId: args.issueId, userId: user._id });
  },
});

export const unfollow = mutation({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const { subscription } = await subscriptionFor(ctx, args.issueId);
    if (subscription) await ctx.db.delete(subscription._id);
  },
});

export const isFollowing = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const { subscription } = await subscriptionFor(ctx, args.issueId);
    return subscription !== null;
  },
});
