/**
 * Issue attachment management.
 *
 * Supports four types: file, image, video, and link.
 * Files, images and videos use Convex _storage; links store a URL + title.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { withWorkspaceAccess } from "./lib/auth";
import { uploadProblem } from "./lib/uploads";
import { visibleIssueOrThrow } from "./lib/visibility";

/** How long after an upload resolveStorageUrl still resolves the file. */
const RESOLVE_WINDOW_MS = 15 * 60 * 1000;

// ─── Queries ──────────────────────────────────────────────────────────────

export const listByIssue = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    await visibleIssueOrThrow(ctx, args.issueId);

    const attachments = await ctx.db
      .query("attachments")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    // Resolve storage URLs for file/image attachments
    const enriched = await Promise.all(
      attachments.map(async (attachment) => {
        if (attachment.storageId) {
          const url = await ctx.storage.getUrl(attachment.storageId);
          return { ...attachment, url: url ?? attachment.url };
        }
        return attachment;
      }),
    );

    return enriched;
  },
});

/**
 * Resolve a Convex storage ID to a public URL, right after uploading it.
 * Used for inline media in the rich text editors and the phone's comment box.
 * Only for someone who can see the issue being edited (workspace, private Team
 * and Project), and only for a file within the upload limits.
 */
export const resolveStorageUrl = mutation({
  args: {
    issueId: v.id("issues"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    await visibleIssueOrThrow(ctx, args.issueId);

    // Inline images have no attachment row: every caller resolves the file it
    // just uploaded, so freshness is what ties the file to the upload.
    // shortcut: Convex doesn't say who uploaded a file, so whoever learns its id in those 15
    // minutes can resolve it through an issue of their own. Only the uploader and people who
    // can open the file anyway are told the id.
    const file = await ctx.db.system.get(args.storageId);
    if (!file || Date.now() - file._creationTime > RESOLVE_WINDOW_MS) {
      throw new ConvexError("File not found");
    }
    const problem = uploadProblem(file);
    if (problem) throw new ConvexError(problem);

    return await ctx.storage.getUrl(args.storageId);
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Generate an upload URL for file/image attachments.
 * The client uploads directly to Convex storage, then calls addFile.
 */
export const generateUploadUrl = mutation({
  args: {
    issueId: v.id("issues"),
  },
  handler: async (ctx, args) => {
    await visibleIssueOrThrow(ctx, args.issueId, { requireRole: "member" });

    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Create an attachment record after a file/image has been uploaded to storage.
 */
export const addFile = mutation({
  args: {
    issueId: v.id("issues"),
    storageId: v.id("_storage"),
    name: v.string(),
    type: v.union(v.literal("file"), v.literal("image"), v.literal("video")),
    mimeType: v.optional(v.string()),
    size: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { issue, user } = await visibleIssueOrThrow(ctx, args.issueId, { requireRole: "member" });
    // The stored file decides: the size and mimeType args the clients send are ignored.
    const file = await ctx.db.system.get(args.storageId);
    if (!file) throw new ConvexError("File not found");
    const problem = uploadProblem(file);
    if (problem) throw new ConvexError(problem);

    const attachmentId = await ctx.db.insert("attachments", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      type: args.type,
      name: args.name,
      storageId: args.storageId,
      mimeType: file.contentType,
      size: file.size,
      createdBy: user._id,
    });

    return attachmentId;
  },
});

/**
 * Add a link attachment (URL + name).
 */
export const addLink = mutation({
  args: {
    issueId: v.id("issues"),
    name: v.string(),
    url: v.string(),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) {
      throw new ConvexError("Issue not found");
    }

    const { user } = await withWorkspaceAccess(ctx, issue.workspaceId, {
      requireRole: "member",
    });

    const attachmentId = await ctx.db.insert("attachments", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      type: "link",
      name: args.name,
      url: args.url,
      createdBy: user._id,
    });

    return attachmentId;
  },
});

/**
 * Remove an attachment. Deletes from storage if it's a file/image.
 */
export const remove = mutation({
  args: { attachmentId: v.id("attachments") },
  handler: async (ctx, args) => {
    const attachment = await ctx.db.get(args.attachmentId);
    if (!attachment) {
      throw new ConvexError("Attachment not found");
    }

    await withWorkspaceAccess(ctx, attachment.workspaceId, {
      requireRole: "member",
    });

    // Delete from storage if applicable
    if (attachment.storageId) {
      await ctx.storage.delete(attachment.storageId);
    }

    await ctx.db.delete(args.attachmentId);

    return null;
  },
});
