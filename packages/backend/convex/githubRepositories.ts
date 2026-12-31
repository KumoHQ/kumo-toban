/**
 * GitHub repository management.
 *
 * Tracks which GitHub repos are connected to a workspace.
 * Repos are validated against the GitHub API before being added (via actions).
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import { withWorkspaceAccess } from "./lib/auth";

// ─── Internal (used by actions) ─────────────────────────────────────────────

/**
 * Save a validated repo. Internal — called by githubActions after validation.
 */
export const addInternal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    githubId: v.number(),
    owner: v.string(),
    name: v.string(),
    fullName: v.string(),
    defaultBranch: v.string(),
    description: v.optional(v.string()),
    isPrivate: v.boolean(),
    url: v.string(),
    language: v.optional(v.string()),
    addedBy: v.id("users"),
  },
  handler: async (ctx, args) => {
    // Check for duplicate
    const existing = await ctx.db
      .query("githubRepositories")
      .withIndex("by_workspace_github_id", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("githubId", args.githubId),
      )
      .unique();

    if (existing) {
      throw new ConvexError("This repository is already connected");
    }

    return await ctx.db.insert("githubRepositories", {
      workspaceId: args.workspaceId,
      githubId: args.githubId,
      owner: args.owner,
      name: args.name,
      fullName: args.fullName,
      defaultBranch: args.defaultBranch,
      description: args.description,
      isPrivate: args.isPrivate,
      url: args.url,
      language: args.language,
      addedBy: args.addedBy,
      addedAt: Date.now(),
    });
  },
});

// ─── Public Queries ─────────────────────────────────────────────────────────

/**
 * List all connected repos for a workspace.
 * Requires member+ role.
 */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });

    return await ctx.db
      .query("githubRepositories")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
  },
});

// ─── Public Mutations ───────────────────────────────────────────────────────

/**
 * Remove a connected repo.
 * Requires admin+ role.
 */
export const remove = mutation({
  args: { repoId: v.id("githubRepositories") },
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo) {
      throw new ConvexError("Repository not found");
    }

    await withWorkspaceAccess(ctx, repo.workspaceId, {
      requireRole: "admin",
    });

    await ctx.db.delete(args.repoId);
    return null;
  },
});
