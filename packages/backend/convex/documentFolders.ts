/**
 * Document folder management for workspaces.
 *
 * Folders organize documents within a workspace and map to Google Drive folders.
 * The Drive actions (documentActions.ts) call the internal functions: getForEdit
 * checks access, and the writes run after it.
 */

import { ConvexError, v } from "convex/values";
import { query, internalQuery, internalMutation } from "./_generated/server";
import { peopleById, withWorkspaceAccess } from "./lib/auth";

// ─── Internal Queries ──────────────────────────────────────────────────────

/** A folder, for renaming or deleting it. Requires member+ role. */
export const getForEdit = internalQuery({
  args: { folderId: v.id("documentFolders") },
  handler: async (ctx, args) => {
    const folder = await ctx.db.get(args.folderId);
    if (!folder) throw new ConvexError("Folder not found");
    await withWorkspaceAccess(ctx, folder.workspaceId, { requireRole: "member" });
    return folder;
  },
});

// ─── Internal Mutations ────────────────────────────────────────────────────

/**
 * Insert a new folder.
 * Internal only -- called by actions after creating the Drive folder.
 * Resolves current user from auth identity email.
 */
export const createInternal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    driveId: v.string(),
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

    const folderId = await ctx.db.insert("documentFolders", {
      workspaceId: args.workspaceId,
      name: args.name,
      driveId: args.driveId,
      createdBy: user._id,
    });

    return folderId;
  },
});

/**
 * Delete a folder by ID.
 * Internal only -- called by actions after cleaning up Drive resources.
 */
export const removeInternal = internalMutation({
  args: { folderId: v.id("documentFolders") },
  handler: async (ctx, args) => {
    await ctx.db.delete(args.folderId);
  },
});

/**
 * Rename a folder.
 * Internal only -- called by actions after renaming on Drive.
 */
export const renameInternal = internalMutation({
  args: { folderId: v.id("documentFolders"), name: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.folderId, { name: args.name });
  },
});

// ─── Public Queries ────────────────────────────────────────────────────────

/**
 * List all folders in a workspace.
 * Each comes with who made it and how many documents are in it.
 * Requires viewer+ role.
 */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "viewer",
    });

    const folders = await ctx.db
      .query("documentFolders")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const people = await peopleById(ctx, folders.map((f) => f.createdBy));
    return await Promise.all(
      folders.map(async (folder) => ({
        ...folder,
        creator: people.get(folder.createdBy) ?? null,
        documentCount: (await ctx.db.query("documents").withIndex("by_folder", (q) => q.eq("folderId", folder._id)).collect()).length,
      })),
    );
  },
});
