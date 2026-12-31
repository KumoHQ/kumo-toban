/**
 * Checklist (acceptance criteria / test cases) management.
 *
 * Each issue can have multiple named checklists, each with independently
 * checkable items. Supports duplication for multi-team testing.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { assertCanEditIssue } from "./lib/permissions";
import { visibleIssueOrThrow, visiblePartOrThrow } from "./lib/visibility";

// ─── Queries ──────────────────────────────────────────────────────────────

export const listByIssue = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    await visibleIssueOrThrow(ctx, args.issueId);

    const checklists = await ctx.db
      .query("checklists")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    return checklists.sort((a, b) => a.sortOrder - b.sortOrder);
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

export const create = mutation({
  args: {
    issueId: v.id("issues"),
    name: v.string(),
    items: v.optional(
      v.array(
        v.object({
          id: v.string(),
          text: v.string(),
          completed: v.boolean(),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const { issue } = await visibleIssueOrThrow(ctx, args.issueId, { requireRole: "member" });

    // Calculate sort order
    const existing = await ctx.db
      .query("checklists")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    const maxSort = existing.reduce((max, c) => Math.max(max, c.sortOrder), 0);

    const checklistId = await ctx.db.insert("checklists", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      name: args.name,
      items: args.items ?? [],
      sortOrder: maxSort + 1000,
    });

    return checklistId;
  },
});

export const update = mutation({
  args: {
    checklistId: v.id("checklists"),
    name: v.optional(v.string()),
    items: v.optional(
      v.array(
        v.object({
          id: v.string(),
          text: v.string(),
          completed: v.boolean(),
        }),
      ),
    ),
  },
  handler: async (ctx, args) => {
    await visiblePartOrThrow(ctx, "checklists", args.checklistId);

    const updates: Record<string, unknown> = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.items !== undefined) updates.items = args.items;

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.checklistId, updates);
    }

    return args.checklistId;
  },
});

/**
 * Tick or untick one item. Patches only that item against the stored list, so
 * two people ticking different items at once both keep their tick, where
 * `update` would write back each client's whole (stale) items array.
 * Takes the wanted state rather than flipping, so a repeated tick stays ticked.
 * Same edit rule as `issues.update`.
 */
export const toggleItem = mutation({
  args: {
    checklistId: v.id("checklists"),
    itemId: v.string(),
    completed: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { part: checklist, issue, user, role } = await visiblePartOrThrow(ctx, "checklists", args.checklistId);
    assertCanEditIssue(role, user, issue);

    if (!checklist.items.some((item) => item.id === args.itemId)) {
      throw new ConvexError("Checklist item not found");
    }
    await ctx.db.patch(args.checklistId, {
      items: checklist.items.map((item) =>
        item.id === args.itemId ? { ...item, completed: args.completed } : item,
      ),
    });

    return args.checklistId;
  },
});

/**
 * Duplicate a checklist with all items reset to uncompleted.
 * Useful for creating team-specific copies of acceptance criteria.
 */
export const duplicate = mutation({
  args: {
    checklistId: v.id("checklists"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const { part: checklist } = await visiblePartOrThrow(ctx, "checklists", args.checklistId);

    // Calculate sort order
    const existing = await ctx.db
      .query("checklists")
      .withIndex("by_issue", (q) => q.eq("issueId", checklist.issueId))
      .collect();

    const maxSort = existing.reduce((max, c) => Math.max(max, c.sortOrder), 0);

    // Duplicate with all items unchecked
    const newChecklistId = await ctx.db.insert("checklists", {
      issueId: checklist.issueId,
      workspaceId: checklist.workspaceId,
      name: args.name,
      items: checklist.items.map((item) => ({
        ...item,
        id: crypto.randomUUID(),
        completed: false,
      })),
      sortOrder: maxSort + 1000,
    });

    return newChecklistId;
  },
});

export const remove = mutation({
  args: { checklistId: v.id("checklists") },
  handler: async (ctx, args) => {
    await visiblePartOrThrow(ctx, "checklists", args.checklistId);

    await ctx.db.delete(args.checklistId);

    return null;
  },
});

// ─── Internal Mutations (Agent) ──────────────────────────────────────────

/**
 * Create a checklist from the AI agent. Internal only.
 */
export const createFromAgent = internalMutation({
  args: {
    issueId: v.id("issues"),
    name: v.string(),
    items: v.array(
      v.object({
        id: v.string(),
        text: v.string(),
        completed: v.boolean(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) throw new Error("Issue not found");

    const existing = await ctx.db
      .query("checklists")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    const maxSort = existing.reduce(
      (max, c) => Math.max(max, c.sortOrder),
      0,
    );

    return await ctx.db.insert("checklists", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      name: args.name,
      items: args.items,
      sortOrder: maxSort + 1000,
    });
  },
});
