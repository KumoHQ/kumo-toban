/**
 * Issue comments with threading support.
 *
 * Comments belong to an issue, support parent-child threading via
 * parentCommentId, and trigger activity logs and subscriber notifications.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import { withWorkspaceAccess, resolveAvatarUrl } from "./lib/auth";
import {
  logActivity,
  notifyComment,
  ensureSubscription,
  deleteCommentNotifications,
} from "./activities";
import { onNewComment } from "./extensions/comments";
import { syncCommentFields } from "./lib/mentions";
import { commentBodyOrThrow } from "./lib/sanitizeHtml";
import { visibleIssueOrThrow } from "./lib/visibility";

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List comments for an issue ordered by creation time.
 * Joins with author user data. Includes parentCommentId for threading.
 */
export const listByIssue = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    await withWorkspaceAccess(ctx, issue.workspaceId);

    const comments = await ctx.db
      .query("comments")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    const commentsWithAuthors = await Promise.all(
      comments.map(async (comment) => {
        const author = await ctx.db.get(comment.authorId);
        return {
          ...comment,
          author: author
            ? {
                _id: author._id,
                name: author.name,
                email: author.email,
                avatarUrl: await resolveAvatarUrl(ctx, author),
              }
            : null,
        };
      }),
    );

    return commentsWithAuthors;
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Create a comment on an issue.
 *
 * Logs a "commented" activity, notifies subscribers (except the author),
 * and auto-subscribes the commenter to the issue.
 */
export const create = mutation({
  args: {
    issueId: v.id("issues"),
    body: v.string(),
    parentCommentId: v.optional(v.id("comments")),
  },
  handler: async (ctx, args) => {
    const { issue, user } = await visibleIssueOrThrow(ctx, args.issueId, {
      requireRole: "member",
    });

    // Validate parent comment if provided
    if (args.parentCommentId) {
      const parentComment = await ctx.db.get(args.parentCommentId);
      if (!parentComment || parentComment.issueId !== args.issueId) {
        throw new ConvexError("Parent comment not found on this issue");
      }
    }

    // Insert the comment
    const body = commentBodyOrThrow(args.body);
    const commentId = await ctx.db.insert("comments", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      authorId: user._id,
      body,
      parentCommentId: args.parentCommentId,
    });
    await syncCommentFields(ctx, args.issueId);

    // Log activity
    await logActivity(
      ctx, args.issueId, issue.workspaceId, user._id, "commented",
    );

    // Mentioned members follow and get "mentioned"; other followers get "commented"
    await notifyComment(
      ctx, args.issueId, issue.workspaceId, user._id, body, commentId,
    );

    // Auto-subscribe commenter
    await ensureSubscription(ctx, args.issueId, user._id);

    await onNewComment(ctx, { issueId: args.issueId, workspaceId: issue.workspaceId, authorId: user._id, body });

    return commentId;
  },
});

/**
 * Update a comment's body. Only the original author can edit their comment.
 */
export const update = mutation({
  args: {
    commentId: v.id("comments"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const comment = await ctx.db.get(args.commentId);
    if (!comment) {
      throw new ConvexError("Comment not found");
    }

    const { user } = await withWorkspaceAccess(ctx, comment.workspaceId, {
      requireRole: "member",
    });

    // Only the author can edit
    if (comment.authorId !== user._id) {
      throw new ConvexError("You can only edit your own comments");
    }

    await ctx.db.patch(args.commentId, {
      body: commentBodyOrThrow(args.body),
      updatedAt: Date.now(),
    });
    await syncCommentFields(ctx, comment.issueId);

    return args.commentId;
  },
});

/**
 * Create a comment from the AI agent.
 * Accepts an explicit authorId since the agent action lacks user auth context.
 */
export const createFromAgent = internalMutation({
  args: {
    issueId: v.id("issues"),
    workspaceId: v.id("workspaces"),
    authorId: v.id("users"),
    body: v.string(),
  },
  handler: async (ctx, args) => {
    const body = commentBodyOrThrow(args.body);
    const commentId = await ctx.db.insert("comments", {
      issueId: args.issueId,
      workspaceId: args.workspaceId,
      authorId: args.authorId,
      body,
    });
    await syncCommentFields(ctx, args.issueId);

    await logActivity(
      ctx, args.issueId, args.workspaceId, args.authorId, "commented",
    );

    await notifyComment(
      ctx, args.issueId, args.workspaceId, args.authorId, body, commentId,
    );

    await ensureSubscription(ctx, args.issueId, args.authorId);

    return commentId;
  },
});

/**
 * Delete a comment and the notifications pointing at it. The author can
 * delete their own, or admin+ can delete any.
 */
export const remove = mutation({
  args: { commentId: v.id("comments") },
  handler: async (ctx, args) => {
    const comment = await ctx.db.get(args.commentId);
    if (!comment) {
      throw new ConvexError("Comment not found");
    }

    const { user, role } = await withWorkspaceAccess(
      ctx,
      comment.workspaceId,
      { requireRole: "member" },
    );

    // Author can delete their own; admin/owner can delete any
    if (comment.authorId !== user._id && role !== "admin" && role !== "owner") {
      throw new ConvexError(
        "You can only delete your own comments, or be an admin",
      );
    }

    await ctx.db.delete(args.commentId);
    await deleteCommentNotifications(ctx, comment);
    await syncCommentFields(ctx, comment.issueId);

    return null;
  },
});
