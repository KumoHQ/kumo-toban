/**
 * Upload links — a one-time page where a person drops files to post them on an
 * issue as a comment by the link's creator. For MCP clients that can see a
 * file but can't send its bytes (claude.ai, Claude Desktop): the agent calls
 * create_upload_link and hands the person the URL.
 *
 * The token is the credential (like an invitation link): stored as a SHA-256
 * hash, valid 30 minutes, usable once, and it only accepts files uploaded
 * after it was created.
 */

import { ConvexError, v } from "convex/values";
import { action, internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { uploadProblem } from "./lib/uploads";
import { assertIssueVisibleTo } from "./lib/visibility";
import { mediaBlockHtml } from "./lib/commentMedia";
import { sha256Hex } from "./lib/tokens";

export const UPLOAD_LINK_TTL_MS = 30 * 60 * 1000;
const MAX_FILES = 8;

async function findLink(ctx: QueryCtx, token: string): Promise<Doc<"uploadLinks"> | null> {
  const tokenHash = await sha256Hex(token);
  return await ctx.db
    .query("uploadLinks")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .unique();
}

/** Why the link can't be used right now, or null. */
function linkProblem(link: Doc<"uploadLinks"> | null): string | null {
  if (!link) return "This upload link is not valid.";
  if (link.usedAt) return "This upload link has already been used. Ask for a new one.";
  if (link.expiresAt < Date.now()) return "This upload link has expired. Ask for a new one.";
  return null;
}

/** Called by the MCP executor, which mints the token and keeps it out of the DB. */
export const createInternal = internalMutation({
  args: {
    tokenHash: v.string(),
    issueId: v.id("issues"),
    createdBy: v.id("users"),
    comment: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) throw new Error("Issue not found");
    await assertIssueVisibleTo(ctx, issue, args.createdBy);
    const expiresAt = Date.now() + UPLOAD_LINK_TTL_MS;
    await ctx.db.insert("uploadLinks", { ...args, workspaceId: issue.workspaceId, expiresAt });
    return { expiresAt, issueIdentifier: issue.identifier };
  },
});

/** What the upload page shows. Public: the token is the credential. */
export const get = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const link = await findLink(ctx, args.token);
    if (!link) return null;
    const issue = await ctx.db.get(link.issueId);
    const workspace = await ctx.db.get(link.workspaceId);
    const creator = await ctx.db.get(link.createdBy);
    if (!issue || !workspace) return null;
    return {
      issueId: issue._id,
      issueIdentifier: issue.identifier,
      issueTitle: issue.title,
      teamId: issue.teamId,
      workspaceName: workspace.name,
      workspaceSlug: workspace.slug,
      creatorName: creator?.name ?? "Someone",
      comment: link.comment ?? "",
      expiresAt: link.expiresAt,
      used: link.usedAt !== undefined,
    };
  },
});

export const generateUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const problem = linkProblem(await findLink(ctx, args.token));
    if (problem) throw new ConvexError(problem);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Validates the link and the uploaded files and marks the link used, in one
 * transaction so a link can't be submitted twice.
 */
export const claimInternal = internalMutation({
  args: { token: v.string(), storageIds: v.array(v.id("_storage")) },
  handler: async (ctx, args) => {
    const link = await findLink(ctx, args.token);
    const problem = linkProblem(link);
    if (problem || !link) throw new ConvexError(problem ?? "This upload link is not valid.");
    if (args.storageIds.length === 0) throw new ConvexError("Add at least one file.");
    if (args.storageIds.length > MAX_FILES) throw new ConvexError(`At most ${MAX_FILES} files at a time.`);

    const files: Array<{ storageId: Id<"_storage">; size: number; contentType: string }> = [];
    for (const storageId of args.storageIds) {
      const file = await ctx.db.system.get(storageId);
      // Only files uploaded through this link's lifetime — never an existing file by id.
      if (!file || file._creationTime < link._creationTime) throw new ConvexError("A file is missing. Upload it again.");
      const refused = uploadProblem(file);
      if (refused) throw new ConvexError(refused);
      files.push({ storageId, size: file.size, contentType: file.contentType ?? "application/octet-stream" });
    }
    const issue = await ctx.db.get(link.issueId);
    if (!issue) throw new ConvexError("The issue no longer exists.");
    await ctx.db.patch(link._id, { usedAt: Date.now() });
    return {
      linkId: link._id,
      issueId: link.issueId,
      issueIdentifier: issue.identifier,
      workspaceId: link.workspaceId,
      createdBy: link.createdBy,
      files,
    };
  },
});

export const releaseInternal = internalMutation({
  args: { linkId: v.id("uploadLinks") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.linkId, { usedAt: undefined });
  },
});

/** Posts the uploaded files (and the comment text) on the issue as the link creator. */
export const submit = action({
  args: {
    token: v.string(),
    comment: v.string(),
    files: v.array(v.object({ storageId: v.id("_storage"), name: v.string() })),
  },
  handler: async (ctx, args): Promise<{ issueIdentifier: string }> => {
    const claim = await ctx.runMutation(internal.uploadLinks.claimInternal, {
      token: args.token,
      storageIds: args.files.map((f) => f.storageId),
    });
    try {
      let mediaHtml = "";
      for (const [i, file] of claim.files.entries()) {
        const url = await ctx.storage.getUrl(file.storageId);
        if (!url) throw new ConvexError("A file is missing. Upload it again.");
        mediaHtml += mediaBlockHtml(url, args.files[i]!.name, file.contentType, file.size);
      }
      await ctx.runMutation(internal.api.internal.addComment, {
        issueId: claim.issueId,
        workspaceId: claim.workspaceId,
        authorId: claim.createdBy,
        body: args.comment,
        mediaHtml,
      });
    } catch (err) {
      // Nothing was posted: let the person retry with the same link.
      await ctx.runMutation(internal.uploadLinks.releaseInternal, { linkId: claim.linkId });
      throw err;
    }
    return { issueIdentifier: claim.issueIdentifier };
  },
});
