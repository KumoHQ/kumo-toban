"use node";

/**
 * Document actions for Google Drive integration.
 *
 * Actions run in the Node.js runtime and can call external APIs (Google Drive)
 * as well as internal queries/mutations via ctx.runQuery / ctx.runMutation.
 *
 * Anyone can call a public action, so each one asks getForCreate or getForEdit
 * first: they check the signed-in person's role in the workspace.
 */

import { v } from "convex/values";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  createFolder as driveCreateFolder,
  createGoogleFile,
  uploadFile as driveUploadFile,
  shareFileWithAnyone as driveShareFileWithAnyone,
  deleteFile as driveDeleteFile,
  renameFile as driveRenameFile,
  type GoogleDocType,
} from "./lib/googleDrive";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getCredentials(): { email: string; key: string; impersonateEmail?: string } {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  const impersonateEmail = process.env.GOOGLE_DRIVE_IMPERSONATE_EMAIL;
  if (!email || !key) {
    throw new Error(
      "Google Drive is not configured. Set GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY environment variables.",
    );
  }
  return { email, key: key.replace(/\\n/g, "\n"), impersonateEmail: impersonateEmail || undefined };
}

/** Checks the caller may add to the workspace, and returns the Drive folder the new file goes in. */
async function parentForNewFile(
  ctx: ActionCtx,
  args: { workspaceId: Id<"workspaces">; folderId?: Id<"documentFolders"> },
): Promise<string> {
  const folder: string | null = await ctx.runQuery(internal.documents.getForCreate, {
    workspaceId: args.workspaceId,
    folderId: args.folderId,
  });
  return folder ?? (await ctx.runAction(internal.documentActions.ensureWorkspaceFolder, { workspaceId: args.workspaceId }));
}

// ─── Actions ──────────────────────────────────────────────────────────────────

/**
 * Ensure the workspace has a root Google Drive folder.
 * Returns the existing folder ID or creates a new one and persists it.
 */
export const ensureWorkspaceFolder = internalAction({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<string> => {
    const creds = getCredentials();
    const workspace = await ctx.runQuery(
      internal.documents.getWorkspaceForDrive,
      { workspaceId: args.workspaceId },
    );

    if (workspace.driveFolderId) {
      return workspace.driveFolderId;
    }

    const folder = await driveCreateFolder(
      creds,
      null,
      `Kumo - ${workspace.name}`,
    );

    const kept = await ctx.runMutation(internal.documents.setWorkspaceDriveFolderId, {
      workspaceId: args.workspaceId,
      driveFolderId: folder.id,
    });
    // Two first files at once each make a folder, and one of them is kept.
    if (kept !== folder.id) await driveDeleteFile(creds, folder.id).catch(() => {});

    return kept;
  },
});

/**
 * Create a new folder inside the workspace's root Drive folder.
 * Returns the Convex folder ID.
 */
export const createFolder = action({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
  },
  handler: async (ctx, args): Promise<Id<"documentFolders">> => {
    const rootFolderId = await parentForNewFile(ctx, args);
    const creds = getCredentials();

    const folder = await driveCreateFolder(creds, rootFolderId, args.name);

    const folderId = await ctx.runMutation(
      internal.documentFolders.createInternal,
      {
        workspaceId: args.workspaceId,
        name: args.name,
        driveId: folder.id,
      },
    );

    return folderId;
  },
});

/**
 * Create a new Google Doc/Sheet/Slides file and track it in Convex.
 * Returns the Convex document ID and the Drive URL.
 */
export const createDocument = action({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    type: v.union(
      v.literal("document"),
      v.literal("spreadsheet"),
      v.literal("presentation"),
    ),
    folderId: v.optional(v.id("documentFolders")),
  },
  handler: async (ctx, args): Promise<{ documentId: Id<"documents">; driveUrl: string }> => {
    const parentDriveId = await parentForNewFile(ctx, args);
    const creds = getCredentials();

    const file = await createGoogleFile(
      creds,
      parentDriveId,
      args.name,
      args.type as GoogleDocType,
    );

    // Shared by link, so opening it needs no Google account that Kumo knows of.
    await driveShareFileWithAnyone(creds, file.id, "writer");

    const documentId = await ctx.runMutation(
      internal.documents.createInternal,
      {
        workspaceId: args.workspaceId,
        folderId: args.folderId,
        name: args.name,
        mimeType: file.mimeType,
        driveId: file.id,
        driveUrl: file.url,
      },
    );

    // Schedule RAG indexing for AI search
    await ctx.scheduler.runAfter(0, internal.rag.indexDocument, {
      workspaceId: args.workspaceId,
      documentId,
      driveId: file.id,
      name: args.name,
      mimeType: file.mimeType,
    });

    return { documentId, driveUrl: file.url };
  },
});

/**
 * Upload a file from Convex storage to Google Drive and track it in Convex.
 * The temporary storage blob is deleted after a successful upload.
 * Returns the Convex document ID and the Drive URL.
 */
export const uploadDocument = action({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    mimeType: v.string(),
    folderId: v.optional(v.id("documentFolders")),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args): Promise<{ documentId: Id<"documents">; driveUrl: string }> => {
    const parentDriveId = await parentForNewFile(ctx, args);
    const creds = getCredentials();

    // Read file from Convex storage
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) {
      throw new Error("File not found in storage");
    }
    const buffer = Buffer.from(await blob.arrayBuffer());

    // Upload to Google Drive
    const file = await driveUploadFile(
      creds,
      parentDriveId,
      args.name,
      args.mimeType,
      buffer,
    );

    // Shared by link, so opening it needs no Google account that Kumo knows of.
    await driveShareFileWithAnyone(creds, file.id, "writer");

    // Clean up temporary storage
    await ctx.storage.delete(args.storageId);

    // Persist document metadata in Convex
    const documentId = await ctx.runMutation(
      internal.documents.createInternal,
      {
        workspaceId: args.workspaceId,
        folderId: args.folderId,
        name: args.name,
        mimeType: args.mimeType,
        driveId: file.id,
        driveUrl: file.url,
        size: file.size,
      },
    );

    // Schedule RAG indexing for AI search
    await ctx.scheduler.runAfter(0, internal.rag.indexDocument, {
      workspaceId: args.workspaceId,
      documentId,
      driveId: file.id,
      name: args.name,
      mimeType: args.mimeType,
    });

    return { documentId, driveUrl: file.url };
  },
});

/**
 * Delete a document from Google Drive and Convex.
 * Drive deletion errors are swallowed (the file may already be gone).
 */
export const deleteDocument = action({
  args: { documentId: v.id("documents") },
  handler: async (ctx, args): Promise<void> => {
    const doc = await ctx.runQuery(internal.documents.getForEdit, {
      documentId: args.documentId,
    });
    const creds = getCredentials();

    try {
      await driveDeleteFile(creds, doc.driveId);
    } catch {
      // File may already be deleted from Drive — continue with Convex cleanup.
    }

    // Schedule RAG removal for AI search cleanup
    await ctx.scheduler.runAfter(0, internal.rag.removeDocument, {
      workspaceId: doc.workspaceId,
      documentId: args.documentId,
    });

    await ctx.runMutation(internal.documents.removeInternal, {
      documentId: args.documentId,
    });
  },
});

/**
 * Delete a folder, all its documents from Google Drive, and the Convex records.
 * Individual Drive deletion errors are swallowed so the operation always cleans
 * up Convex state even if Drive files are already gone.
 */
export const deleteFolder = action({
  args: { folderId: v.id("documentFolders") },
  handler: async (ctx, args): Promise<void> => {
    const folder = await ctx.runQuery(
      internal.documentFolders.getForEdit,
      { folderId: args.folderId },
    );
    const creds = getCredentials();

    const documents = await ctx.runQuery(
      internal.documents.listByFolderInternal,
      { folderId: args.folderId },
    );

    // Delete each document from Drive (best-effort) and schedule RAG removal
    for (const doc of documents) {
      try {
        await driveDeleteFile(creds, doc.driveId);
      } catch {
        // Continue — file may already be gone.
      }

      // Schedule RAG removal for AI search cleanup
      await ctx.scheduler.runAfter(0, internal.rag.removeDocument, {
        workspaceId: doc.workspaceId,
        documentId: doc._id,
      });
    }

    // Delete the folder itself from Drive (best-effort)
    try {
      await driveDeleteFile(creds, folder.driveId);
    } catch {
      // Continue — folder may already be gone.
    }

    // Clean up Convex records
    await ctx.runMutation(internal.documents.removeByFolderInternal, {
      folderId: args.folderId,
    });

    await ctx.runMutation(internal.documentFolders.removeInternal, {
      folderId: args.folderId,
    });
  },
});

/**
 * Rename a document in Google Drive and update the Convex record.
 */
export const renameDocument = action({
  args: {
    documentId: v.id("documents"),
    name: v.string(),
  },
  handler: async (ctx, args): Promise<void> => {
    const doc = await ctx.runQuery(internal.documents.getForEdit, {
      documentId: args.documentId,
    });
    const creds = getCredentials();

    // Rename on Google Drive
    await driveRenameFile(creds, doc.driveId, args.name);

    // Update Convex record
    await ctx.runMutation(internal.documents.renameInternal, {
      documentId: args.documentId,
      name: args.name,
    });
  },
});

/**
 * Rename a folder in Google Drive and update the Convex record.
 */
export const renameFolder = action({
  args: {
    folderId: v.id("documentFolders"),
    name: v.string(),
  },
  handler: async (ctx, args): Promise<void> => {
    const folder = await ctx.runQuery(internal.documentFolders.getForEdit, {
      folderId: args.folderId,
    });
    await driveRenameFile(getCredentials(), folder.driveId, args.name);
    await ctx.runMutation(internal.documentFolders.renameInternal, args);
  },
});
