/**
 * GitHub token management.
 *
 * Stores a single GitHub PAT per workspace for AI code access.
 * The token is stored directly (not hashed) because we need it for API calls.
 * Only the prefix is exposed to the frontend.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { withWorkspaceAccess } from "./lib/auth";
import { isStaff } from "./lib/platformRoles";

// ─── Internal (used by actions) ─────────────────────────────────────────────

/**
 * Get the raw token for a workspace. Internal only — used by githubActions.
 */
export const getTokenInternal = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("githubTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
  },
});

/**
 * Look up a user by email. Internal — used by githubActions to resolve
 * the authenticated user's Convex ID from action context.
 */
export const getUserByEmail = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();
  },
});

/**
 * Verify user has admin+ access to a workspace. Internal — used by
 * githubActions to enforce authorization (actions can't call withWorkspaceAccess directly).
 */
export const checkWorkspaceAdmin = internalQuery({
  args: { workspaceId: v.id("workspaces"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user) {
      throw new ConvexError("User not found");
    }

    // Staff always have access
    if (isStaff(user.platformRole)) {
      return;
    }

    const membership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace_user", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("userId", args.userId),
      )
      .unique();

    if (!membership || !["admin", "owner"].includes(membership.role)) {
      throw new ConvexError("Insufficient permissions: requires admin role");
    }
  },
});

/**
 * Save a validated GitHub token. Internal only — called by githubActions after
 * the token has been validated against the GitHub API.
 */
export const saveTokenInternal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    token: v.string(),
    tokenPrefix: v.string(),
    ownerLogin: v.string(),
    avatarUrl: v.optional(v.string()),
    addedBy: v.id("users"),
  },
  handler: async (ctx, args) => {
    // Remove any existing token for this workspace
    const existing = await ctx.db
      .query("githubTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();

    if (existing) {
      await ctx.db.delete(existing._id);
    }

    return await ctx.db.insert("githubTokens", {
      workspaceId: args.workspaceId,
      token: args.token,
      tokenPrefix: args.tokenPrefix,
      ownerLogin: args.ownerLogin,
      avatarUrl: args.avatarUrl,
      addedBy: args.addedBy,
      addedAt: Date.now(),
    });
  },
});

// ─── Public Queries ─────────────────────────────────────────────────────────

/**
 * Get the GitHub connection status for a workspace.
 * Returns token metadata (NOT the actual token) or null if not connected.
 * Requires member+ role.
 */
export const get = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });

    const token = await ctx.db
      .query("githubTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();

    if (!token) return null;

    const addedByUser = await ctx.db.get(token.addedBy);

    return {
      _id: token._id,
      tokenPrefix: token.tokenPrefix,
      ownerLogin: token.ownerLogin,
      avatarUrl: token.avatarUrl,
      addedAt: token.addedAt,
      addedBy: addedByUser
        ? { _id: addedByUser._id, name: addedByUser.name, email: addedByUser.email }
        : null,
    };
  },
});

// ─── Public Mutations ───────────────────────────────────────────────────────

/**
 * Remove the GitHub token and all connected repos.
 * Requires admin+ role.
 */
export const remove = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const token = await ctx.db
      .query("githubTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();

    if (!token) {
      throw new ConvexError("No GitHub token found for this workspace");
    }

    // Delete token
    await ctx.db.delete(token._id);

    // Delete all connected repos
    const repos = await ctx.db
      .query("githubRepositories")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    for (const repo of repos) {
      await ctx.db.delete(repo._id);
    }

    return null;
  },
});
