import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { withWorkspaceAccess } from "./lib/auth";
import { onlyVisible, sightOf } from "./lib/visibility";

/** A view's team as its page shows it, or null when it is gone, in another workspace or hidden. */
async function viewTeam(ctx: QueryCtx, sight: Awaited<ReturnType<typeof sightOf>>, workspaceId: Id<"workspaces">, teamId: Id<"teams">) {
  const team = await ctx.db.get(teamId);
  if (team?.workspaceId !== workspaceId || !(await sight.team(team))) return null;
  return { _id: team._id, name: team.name, identifier: team.identifier };
}

const filtersValidator = v.object({
  status: v.array(v.string()),
  priority: v.array(v.string()),
  assigneeId: v.array(v.string()),
  labelId: v.array(v.string()),
  type: v.optional(v.array(v.string())),
  dueDate: v.optional(v.array(v.string())),
  milestoneId: v.optional(v.array(v.string())),
  projectId: v.optional(v.array(v.string())),
  mentionedId: v.optional(v.array(v.string())),
});

const groupByValidator = v.union(
  v.literal("status"),
  v.literal("priority"),
  v.literal("assignee"),
  v.literal("milestone"),
  v.literal("none"),
);

const sortByValidator = v.union(
  v.literal("priority"),
  v.literal("dueDate"),
  v.literal("created"),
  v.literal("updated"),
);

// List views the current user can see: their own + shared
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId);

    const allViews = await ctx.db
      .query("views")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Return views user can see: their own + shared, except those of a Team they can't see
    const sight = await sightOf(ctx, user._id, args.workspaceId);
    const visible = await onlyVisible(allViews, async (view) => view.creatorId === user._id || (view.isShared && (await sight.ofTeam(view))));

    // Fetch team info for team-scoped views
    const viewsWithTeam = await Promise.all(
      visible.map(async (view) => {
        const team = view.teamId ? await viewTeam(ctx, sight, view.workspaceId, view.teamId) : null;
        return { ...view, team, isOwner: view.creatorId === user._id };
      }),
    );

    viewsWithTeam.sort((a, b) => a.sortOrder - b.sortOrder);

    return viewsWithTeam;
  },
});

// Get a single view by ID
export const getById = query({
  args: { viewId: v.id("views") },
  handler: async (ctx, args) => {
    const view = await ctx.db.get(args.viewId);
    if (!view) return null;

    const { user } = await withWorkspaceAccess(ctx, view.workspaceId);

    const sight = await sightOf(ctx, user._id, view.workspaceId);
    if (view.creatorId !== user._id && !(view.isShared && (await sight.ofTeam(view)))) {
      return null;
    }

    const team = view.teamId ? await viewTeam(ctx, sight, view.workspaceId, view.teamId) : null;

    return { ...view, team, isOwner: view.creatorId === user._id };
  },
});

// Create a new view
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    teamId: v.optional(v.id("teams")),
    name: v.string(),
    description: v.optional(v.string()),
    color: v.string(),
    filters: filtersValidator,
    groupBy: groupByValidator,
    sortBy: sortByValidator,
    isShared: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });
    if (args.teamId && !(await viewTeam(ctx, await sightOf(ctx, user._id, args.workspaceId), args.workspaceId, args.teamId))) {
      throw new ConvexError("Team not found in this workspace");
    }

    const existing = await ctx.db
      .query("views")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const maxOrder = existing.reduce((max, v) => Math.max(max, v.sortOrder), 0);

    const viewId = await ctx.db.insert("views", {
      workspaceId: args.workspaceId,
      teamId: args.teamId,
      creatorId: user._id,
      name: args.name,
      description: args.description,
      color: args.color,
      filters: args.filters,
      groupBy: args.groupBy,
      sortBy: args.sortBy,
      isShared: args.isShared,
      sortOrder: maxOrder + 1000,
    });

    return viewId;
  },
});

// Update a view (creator only)
export const update = mutation({
  args: {
    viewId: v.id("views"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    color: v.optional(v.string()),
    filters: v.optional(filtersValidator),
    groupBy: v.optional(groupByValidator),
    sortBy: v.optional(sortByValidator),
    isShared: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const view = await ctx.db.get(args.viewId);
    if (!view) throw new ConvexError("View not found");

    const { user } = await withWorkspaceAccess(ctx, view.workspaceId);

    if (view.creatorId !== user._id) {
      throw new ConvexError("Only the creator can edit this view");
    }

    const { viewId, ...updates } = args;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    await ctx.db.patch(args.viewId, patch);
  },
});

// Delete a view (creator only)
export const remove = mutation({
  args: { viewId: v.id("views") },
  handler: async (ctx, args) => {
    const view = await ctx.db.get(args.viewId);
    if (!view) throw new ConvexError("View not found");

    const { user } = await withWorkspaceAccess(ctx, view.workspaceId);

    if (view.creatorId !== user._id) {
      throw new ConvexError("Only the creator can delete this view");
    }

    await ctx.db.delete(args.viewId);
  },
});
