/**
 * Document management for workspaces.
 *
 * Documents represent files stored in Google Drive and tracked in Convex.
 * They can live at the workspace root or inside a documentFolder.
 * The Drive actions (documentActions.ts) can't read the database, so they ask
 * getForCreate and getForEdit whether the signed-in person may do it.
 * The other internal functions run after that and don't check again.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import { getAuthenticatedUser, peopleById, withWorkspaceAccess } from "./lib/auth";

// ─── Internal Queries ──────────────────────────────────────────────────────

/**
 * Get workspace name and driveFolderId.
 * Internal only -- used by actions to resolve Drive folder context.
 */
export const getWorkspaceForDrive = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }
    return {
      name: workspace.name,
      driveFolderId: workspace.driveFolderId,
    };
  },
});

/**
 * Lets members add a file or folder to a workspace. Returns the Drive id of the
 * folder it goes in, or null for the workspace's own.
 */
export const getForCreate = internalQuery({
  args: {
    workspaceId: v.id("workspaces"),
    folderId: v.optional(v.id("documentFolders")),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, { requireRole: "member" });
    if (!args.folderId) return null;
    const folder = await ctx.db.get(args.folderId);
    if (!folder || folder.workspaceId !== args.workspaceId) {
      throw new ConvexError("Folder not found");
    }
    return folder.driveId;
  },
});

/** A document, for renaming or deleting it. Requires member+ role. */
export const getForEdit = internalQuery({
  args: { documentId: v.id("documents") },
  handler: async (ctx, args) => {
    const document = await ctx.db.get(args.documentId);
    if (!document) throw new ConvexError("Document not found");
    await withWorkspaceAccess(ctx, document.workspaceId, { requireRole: "member" });
    return document;
  },
});

/**
 * List all documents in a folder.
 * Internal only -- used by actions for bulk operations (e.g. folder deletion).
 */
export const listByFolderInternal = internalQuery({
  args: { folderId: v.id("documentFolders") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("documents")
      .withIndex("by_folder", (q) => q.eq("folderId", args.folderId))
      .collect();
  },
});

/**
 * List all documents in a workspace.
 * Internal only -- used by RAG backfill to index existing documents.
 */
export const listByWorkspaceInternal = internalQuery({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("documents")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
  },
});

// ─── Internal Mutations ────────────────────────────────────────────────────

/**
 * Set the workspace's root Drive folder ID, unless it has one by now. Returns
 * the one it has.
 * Internal only -- called once during initial Drive setup.
 */
export const setWorkspaceDriveFolderId = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    driveFolderId: v.string(),
  },
  handler: async (ctx, args) => {
    const current = (await ctx.db.get(args.workspaceId))?.driveFolderId;
    if (current) return current;
    await ctx.db.patch(args.workspaceId, {
      driveFolderId: args.driveFolderId,
    });
    return args.driveFolderId;
  },
});
/**
 * Insert a new document.
 * Internal only -- called by actions after uploading to Drive.
 * Resolves current user from auth identity email for createdBy.
 */
export const createInternal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    folderId: v.optional(v.id("documentFolders")),
    name: v.string(),
    mimeType: v.string(),
    driveId: v.string(),
    driveUrl: v.string(),
    size: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity || !identity.email) {
      throw new ConvexError("Not authenticated");
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", identity.email!))
      .unique();

    if (!user) {
      throw new ConvexError("User not found");
    }

    const documentId = await ctx.db.insert("documents", {
      workspaceId: args.workspaceId,
      folderId: args.folderId,
      name: args.name,
      mimeType: args.mimeType,
      driveId: args.driveId,
      driveUrl: args.driveUrl,
      size: args.size,
      createdBy: user._id,
    });

    return documentId;
  },
});

/**
 * Delete a document by ID.
 * Internal only -- called by actions after removing from Drive.
 */
export const removeInternal = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.documentId);
  },
});

/**
 * Delete all documents in a folder.
 * Internal only -- called by actions during folder deletion.
 * Queries by the by_folder index and deletes every match.
 */
export const removeByFolderInternal = internalMutation({
  args: { folderId: v.id("documentFolders") },
  handler: async (ctx, args) => {
    const documents = await ctx.db
      .query("documents")
      .withIndex("by_folder", (q) => q.eq("folderId", args.folderId))
      .collect();

    await Promise.all(documents.map((doc) => ctx.db.delete(doc._id)));
  },
});

/**
 * Rename a document.
 * Internal only -- called by actions after renaming on Drive.
 */
export const renameInternal = internalMutation({
  args: { documentId: v.id("documents"), name: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.documentId, { name: args.name });
  },
});

// ─── Public Queries ────────────────────────────────────────────────────────

/** Whether this copy of Kumo is connected to Google Drive, where every document is kept. */
export const isDriveConnected = query({
  args: {},
  handler: async (ctx) => {
    await getAuthenticatedUser(ctx);
    return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY);
  },
});

/**
 * List documents in a workspace.
 * If folderId is provided, returns documents in that folder (by_folder index).
 * If no folderId, returns root-level documents only (no folder assigned).
 * Each comes with who added it.
 * Requires viewer+ role.
 */
export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
    folderId: v.optional(v.id("documentFolders")),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "viewer",
    });

    let documents;

    if (args.folderId) {
      const folder = await ctx.db.get(args.folderId);
      if (folder?.workspaceId !== args.workspaceId) return [];
      documents = await ctx.db
        .query("documents")
        .withIndex("by_folder", (q) => q.eq("folderId", args.folderId!))
        .collect();
    } else {
      const allDocs = await ctx.db
        .query("documents")
        .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
        .collect();

      documents = allDocs.filter((d) => !d.folderId);
    }

    const people = await peopleById(ctx, documents.map((d) => d.createdBy));
    return documents.map((d) => ({ ...d, creator: people.get(d.createdBy) ?? null }));
  },
});

// ─── Public Mutations ──────────────────────────────────────────────────────

/**
 * Generate a Convex storage upload URL.
 * Used by the client to upload file blobs before creating a document record.
 * Requires member+ role.
 */
export const generateUploadUrl = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });

    return await ctx.storage.generateUploadUrl();
  },
});
