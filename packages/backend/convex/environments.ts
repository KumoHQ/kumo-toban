import { ConvexError, v } from "convex/values";
import { query, mutation, internalQuery } from "./_generated/server";
import { withWorkspaceAccess } from "./lib/auth";

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, { requireRole: "viewer" });

    const environments = await ctx.db
      .query("environments")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    environments.sort((a, b) => a.sortOrder - b.sortOrder);

    return environments;
  },
});

export const getById = query({
  args: { environmentId: v.id("environments") },
  handler: async (ctx, args) => {
    const env = await ctx.db.get(args.environmentId);
    if (!env) return null;

    await withWorkspaceAccess(ctx, env.workspaceId, { requireRole: "viewer" });

    return env;
  },
});

export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    url: v.string(),
    variables: v.array(
      v.object({
        key: v.string(),
        value: v.string(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const existing = await ctx.db
      .query("environments")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const maxOrder = existing.reduce((max, e) => Math.max(max, e.sortOrder), 0);

    const envId = await ctx.db.insert("environments", {
      workspaceId: args.workspaceId,
      name: args.name,
      url: args.url,
      variables: args.variables,
      createdBy: user._id,
      sortOrder: maxOrder + 1000,
    });

    return envId;
  },
});

export const update = mutation({
  args: {
    environmentId: v.id("environments"),
    name: v.optional(v.string()),
    url: v.optional(v.string()),
    variables: v.optional(
      v.array(
        v.object({
          key: v.string(),
          value: v.string(),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const env = await ctx.db.get(args.environmentId);
    if (!env) throw new ConvexError("Environment not found");

    await withWorkspaceAccess(ctx, env.workspaceId, { requireRole: "admin" });

    const { environmentId, ...updates } = args;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    await ctx.db.patch(args.environmentId, patch);
  },
});

export const remove = mutation({
  args: { environmentId: v.id("environments") },
  handler: async (ctx, args) => {
    const env = await ctx.db.get(args.environmentId);
    if (!env) throw new ConvexError("Environment not found");

    await withWorkspaceAccess(ctx, env.workspaceId, { requireRole: "admin" });

    await ctx.db.delete(args.environmentId);
    return null;
  },
});

// Internal query: get environment by ID (for dispatch action)
export const getByIdInternal = internalQuery({
  args: { environmentId: v.id("environments") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.environmentId);
  },
});
