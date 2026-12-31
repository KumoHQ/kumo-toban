/**
 * Issue template management — workspace-scoped.
 * Templates provide pre-filled field defaults for creating new issues.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { withWorkspaceAccess } from "./lib/auth";

// ─── Queries ───────────────────────────────────────────────────────────

/**
 * List all templates for a workspace, ordered by sortOrder.
 */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId);

    const templates = await ctx.db
      .query("issueTemplates")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId),
      )
      .collect();

    templates.sort((a, b) => a.sortOrder - b.sortOrder);

    return templates;
  },
});

/**
 * Get a single template by ID.
 */
export const getById = query({
  args: { templateId: v.id("issueTemplates") },
  handler: async (ctx, args) => {
    const template = await ctx.db.get(args.templateId);
    if (!template) throw new ConvexError("Template not found");

    await withWorkspaceAccess(ctx, template.workspaceId);

    return template;
  },
});

// ─── Mutations ─────────────────────────────────────────────────────────

/**
 * Create a new issue template.
 */
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    type: v.optional(
      v.union(
        v.literal("story"),
        v.literal("bug"),
        v.literal("enhancement"),
        v.literal("task"),
      ),
    ),
    priority: v.optional(
      v.union(
        v.literal("urgent"),
        v.literal("high"),
        v.literal("medium"),
        v.literal("low"),
        v.literal("none"),
      ),
    ),
    labelIds: v.optional(v.array(v.id("labels"))),
    productLeadId: v.optional(v.id("users")),
    designerId: v.optional(v.id("users")),
    developerId: v.optional(v.id("users")),
    qaId: v.optional(v.id("users")),
    checklistItems: v.optional(
      v.array(
        v.object({
          name: v.string(),
          items: v.array(v.string()),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });

    // Calculate sortOrder
    const existing = await ctx.db
      .query("issueTemplates")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId),
      )
      .collect();

    const maxOrder = existing.reduce(
      (max, t) => Math.max(max, t.sortOrder),
      0,
    );

    const templateId = await ctx.db.insert("issueTemplates", {
      workspaceId: args.workspaceId,
      name: args.name,
      description: args.description,
      type: args.type,
      priority: args.priority,
      labelIds: args.labelIds,
      productLeadId: args.productLeadId,
      designerId: args.designerId,
      developerId: args.developerId,
      qaId: args.qaId,
      checklistItems: args.checklistItems,
      creatorId: user._id,
      sortOrder: maxOrder + 1000,
    });

    return templateId;
  },
});

/**
 * Update an existing template. Null clears the type or the priority.
 */
export const update = mutation({
  args: {
    templateId: v.id("issueTemplates"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    type: v.optional(
      v.union(
        v.literal("story"),
        v.literal("bug"),
        v.literal("enhancement"),
        v.literal("task"),
        v.null(),
      ),
    ),
    priority: v.optional(
      v.union(
        v.literal("urgent"),
        v.literal("high"),
        v.literal("medium"),
        v.literal("low"),
        v.literal("none"),
        v.null(),
      ),
    ),
    labelIds: v.optional(v.array(v.id("labels"))),
    productLeadId: v.optional(v.id("users")),
    designerId: v.optional(v.id("users")),
    developerId: v.optional(v.id("users")),
    qaId: v.optional(v.id("users")),
    checklistItems: v.optional(
      v.array(
        v.object({
          name: v.string(),
          items: v.array(v.string()),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const template = await ctx.db.get(args.templateId);
    if (!template) throw new ConvexError("Template not found");

    await withWorkspaceAccess(ctx, template.workspaceId, {
      requireRole: "member",
    });

    const updates: Record<string, unknown> = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.description !== undefined) updates.description = args.description;
    if (args.type !== undefined) updates.type = args.type ?? undefined;
    if (args.priority !== undefined) updates.priority = args.priority ?? undefined;
    if (args.labelIds !== undefined) updates.labelIds = args.labelIds;
    if (args.productLeadId !== undefined) updates.productLeadId = args.productLeadId;
    if (args.designerId !== undefined) updates.designerId = args.designerId;
    if (args.developerId !== undefined) updates.developerId = args.developerId;
    if (args.qaId !== undefined) updates.qaId = args.qaId;
    if (args.checklistItems !== undefined) updates.checklistItems = args.checklistItems;

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.templateId, updates);
    }
  },
});

/**
 * Delete a template.
 */
export const remove = mutation({
  args: { templateId: v.id("issueTemplates") },
  handler: async (ctx, args) => {
    const template = await ctx.db.get(args.templateId);
    if (!template) throw new ConvexError("Template not found");

    await withWorkspaceAccess(ctx, template.workspaceId, {
      requireRole: "member",
    });

    await ctx.db.delete(args.templateId);
  },
});
