/**
 * Issue relationship management.
 *
 * Supports blocks/blocked_by (with automatic inverse creation),
 * related, and duplicate relationship types between issues.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { withWorkspaceAccess } from "./lib/auth";
import { issueVisibility, visibleIssueOrThrow, visiblePartOrThrow } from "./lib/visibility";
import { logActivity } from "./activities";

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List an issue's relations, without the ones to an issue the caller can't see.
 * Joins with the related issue to include title and identifier.
 */
export const listByIssue = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const { isVisible } = await visibleIssueOrThrow(ctx, args.issueId);

    const relations = await ctx.db
      .query("issueRelations")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    const relationsWithDetails = [];
    for (const relation of relations) {
      const relatedIssue = await ctx.db.get(relation.relatedIssueId);
      if (relatedIssue && !(await isVisible(relatedIssue))) continue;
      relationsWithDetails.push({
        ...relation,
        relatedIssue: relatedIssue && {
          _id: relatedIssue._id,
          title: relatedIssue.title,
          status: relatedIssue.status,
          priority: relatedIssue.priority,
          identifier: relatedIssue.identifier,
        },
      });
    }

    return relationsWithDetails;
  },
});

/**
 * The phone's relations: listByIssue without
 * related issues in a private Team or Project the caller can't see, so a row
 * never opens onto "Issue not found". Empty when the issue itself is gone or
 * hidden.
 */
export const listForPhone = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) return [];
    const { user, role } = await withWorkspaceAccess(ctx, issue.workspaceId);
    const isVisible = issueVisibility(ctx, user, role, { includeArchived: true });
    if (!(await isVisible(issue))) return [];

    const relations = await ctx.db
      .query("issueRelations")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    const rows = [];
    for (const relation of relations) {
      const related = await ctx.db.get(relation.relatedIssueId);
      if (related && (await isVisible(related))) {
        rows.push({
          _id: relation._id,
          type: relation.type,
          relatedIssue: { _id: related._id, identifier: related.identifier, title: related.title },
        });
      }
    }
    return rows;
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Create a relation between two issues.
 *
 * For "blocks" / "blocked_by", automatically creates the inverse relation
 * on the other issue. For "related" and "duplicate", creates a single record.
 */
export const create = mutation({
  args: {
    issueId: v.id("issues"),
    relatedIssueId: v.id("issues"),
    type: v.union(
      v.literal("blocks"),
      v.literal("blocked_by"),
      v.literal("related"),
      v.literal("duplicate"),
    ),
  },
  handler: async (ctx, args) => {
    if (args.issueId === args.relatedIssueId) {
      throw new ConvexError("Cannot create a relation to the same issue");
    }

    const { issue, user, isVisible } = await visibleIssueOrThrow(ctx, args.issueId, { requireRole: "member" });

    const relatedIssue = await ctx.db.get(args.relatedIssueId);
    if (!relatedIssue) {
      throw new ConvexError("Related issue not found");
    }

    // Verify both issues are in the same workspace
    if (issue.workspaceId !== relatedIssue.workspaceId) {
      throw new ConvexError("Both issues must be in the same workspace");
    }

    if (!(await isVisible(relatedIssue))) {
      throw new ConvexError("Related issue not found");
    }

    // Create the primary relation
    const relationId = await ctx.db.insert("issueRelations", {
      issueId: args.issueId,
      relatedIssueId: args.relatedIssueId,
      workspaceId: issue.workspaceId,
      type: args.type,
    });

    // Create inverse for directional types
    if (args.type === "blocks") {
      await ctx.db.insert("issueRelations", {
        issueId: args.relatedIssueId,
        relatedIssueId: args.issueId,
        workspaceId: issue.workspaceId,
        type: "blocked_by",
      });
    } else if (args.type === "blocked_by") {
      await ctx.db.insert("issueRelations", {
        issueId: args.relatedIssueId,
        relatedIssueId: args.issueId,
        workspaceId: issue.workspaceId,
        type: "blocks",
      });
    }

    // Log activity on both issues
    await logActivity(
      ctx, args.issueId, issue.workspaceId, user._id, "relation_added",
    );
    await logActivity(
      ctx, args.relatedIssueId, issue.workspaceId, user._id, "relation_added",
    );

    return relationId;
  },
});

/**
 * Remove a relation and its inverse (if blocks/blocked_by).
 */
export const remove = mutation({
  args: { relationId: v.id("issueRelations") },
  handler: async (ctx, args) => {
    const { part: relation, user, isVisible } = await visiblePartOrThrow(ctx, "issueRelations", args.relationId);
    const relatedIssue = await ctx.db.get(relation.relatedIssueId);
    if (relatedIssue && !(await isVisible(relatedIssue))) {
      throw new ConvexError("Relation not found");
    }

    // Find and delete inverse if directional
    if (relation.type === "blocks" || relation.type === "blocked_by") {
      const inverseType = relation.type === "blocks" ? "blocked_by" : "blocks";

      const inverseRelations = await ctx.db
        .query("issueRelations")
        .withIndex("by_issue", (q) =>
          q.eq("issueId", relation.relatedIssueId),
        )
        .collect();

      const inverse = inverseRelations.find(
        (r) =>
          r.relatedIssueId === relation.issueId && r.type === inverseType,
      );

      if (inverse) {
        await ctx.db.delete(inverse._id);
      }
    }

    // Log activity on both issues
    await logActivity(
      ctx, relation.issueId, relation.workspaceId, user._id, "relation_removed",
    );
    await logActivity(
      ctx, relation.relatedIssueId, relation.workspaceId, user._id, "relation_removed",
    );

    // Delete the primary relation
    await ctx.db.delete(args.relationId);

    return null;
  },
});
