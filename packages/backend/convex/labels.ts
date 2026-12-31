/**
 * Label management for workspaces and teams.
 *
 * Labels can be workspace-wide (teamId omitted) or scoped to a specific team.
 * Deleting a label also removes all issue-label associations.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { withWorkspaceAccess } from "./lib/auth";
import { sightOf, visibleLabels } from "./lib/visibility";

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List labels for a workspace, optionally filtered by team.
 */
export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    teamId: v.optional(v.id("teams")),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "viewer",
    });

    return await visibleLabels(ctx, user._id, args.workspaceId, args.teamId);
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Create a new label. Requires member+ role.
 * Labels can be workspace-scoped (no teamId) or team-scoped.
 */
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    color: v.string(),
    teamId: v.optional(v.id("teams")),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });

    // If team-scoped, verify team belongs to workspace
    if (args.teamId) {
      const team = await ctx.db.get(args.teamId);
      const sight = await sightOf(ctx, user._id, args.workspaceId);
      if (team?.workspaceId !== args.workspaceId || !(await sight.team(team))) {
        throw new ConvexError("Team not found in this workspace");
      }
    }

    const labelId = await ctx.db.insert("labels", {
      workspaceId: args.workspaceId,
      name: args.name,
      color: args.color,
      teamId: args.teamId,
    });

    return labelId;
  },
});

/**
 * Update a label's name or color. Requires member+ role.
 * Verifies the label belongs to a workspace the user can access.
 */
export const update = mutation({
  args: {
    labelId: v.id("labels"),
    name: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const label = await ctx.db.get(args.labelId);
    if (!label) {
      throw new ConvexError("Label not found");
    }

    const { user } = await withWorkspaceAccess(ctx, label.workspaceId);
    const sight = await sightOf(ctx, user._id, label.workspaceId);
    if (!(await sight.ofTeam(label))) throw new ConvexError("Label not found");
    sight.requireRole("member");

    const updates: Record<string, string> = {};

    if (args.name !== undefined) {
      updates.name = args.name;
    }
    if (args.color !== undefined) {
      updates.color = args.color;
    }

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.labelId, updates);
    }

    return args.labelId;
  },
});

/**
 * Delete a label and all its issue-label associations.
 * Requires admin+ role.
 */
export const remove = mutation({
  args: { labelId: v.id("labels") },
  handler: async (ctx, args) => {
    const label = await ctx.db.get(args.labelId);
    if (!label) {
      throw new ConvexError("Label not found");
    }

    await withWorkspaceAccess(ctx, label.workspaceId, {
      requireRole: "admin",
    });

    // Delete all issueLabels entries for this label
    const issueLabels = await ctx.db
      .query("issueLabels")
      .withIndex("by_label", (q) => q.eq("labelId", args.labelId))
      .collect();

    await Promise.all(issueLabels.map((il) => ctx.db.delete(il._id)));

    // Delete the label
    await ctx.db.delete(args.labelId);

    return null;
  },
});
