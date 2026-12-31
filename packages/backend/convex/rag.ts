"use node";

/**
 * RAG (Retrieval-Augmented Generation) for workspace documents.
 *
 * Indexes Google Drive document content into vector embeddings so the AI
 * chat agent can semantically search workspace knowledge.
 */

import { google } from "@ai-sdk/google";
import { RAG } from "@convex-dev/rag";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { exportFileContent } from "./lib/googleDrive";

// ─── RAG Instance ────────────────────────────────────────────────────────────

export const rag = new RAG(components.rag, {
  textEmbeddingModel: google.textEmbeddingModel("gemini-embedding-001"),
  embeddingDimension: 3072,
});

// ─── Internal Actions ────────────────────────────────────────────────────────

/**
 * Download content from Google Drive and add it to the RAG index.
 * Called after a document is created or uploaded.
 */
export const indexDocument = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    documentId: v.id("documents"),
    driveId: v.string(),
    name: v.string(),
    mimeType: v.string(),
  },
  handler: async (ctx, args) => {
    const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
    const impersonateEmail = process.env.GOOGLE_DRIVE_IMPERSONATE_EMAIL;

    if (!email || !key) {
      console.error("Google Drive credentials not configured, skipping RAG indexing");
      return;
    }

    const creds = {
      email,
      key: key.replace(/\\n/g, "\n"),
      impersonateEmail: impersonateEmail || undefined,
    };

    let text: string;
    try {
      text = await exportFileContent(creds, args.driveId, args.mimeType);
    } catch (error) {
      console.error(`Failed to export content for document ${args.name}:`, error);
      return;
    }

    if (!text || text.trim().length === 0) {
      console.log(`Skipping RAG indexing for empty document: ${args.name}`);
      return;
    }

    // Prepend document name as heading for context
    const content = `# ${args.name}\n\n${text}`;

    await rag.add(ctx, {
      namespace: `workspace:${args.workspaceId}`,
      key: args.documentId,
      text: content,
      importance: 0.8,
    });
  },
});

/**
 * Remove embeddings when a document is deleted.
 */
export const removeDocument = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    documentId: v.id("documents"),
  },
  handler: async (ctx, args) => {
    try {
      const namespace = await rag.getNamespace(ctx, {
        namespace: `workspace:${args.workspaceId}`,
      });

      if (!namespace) {
        return;
      }

      await rag.deleteByKey(ctx, {
        namespaceId: namespace.namespaceId,
        key: args.documentId,
      });
    } catch (error) {
      // Ignore errors — the document may not have been indexed
      console.log(`No RAG entry to remove for document ${args.documentId}:`, error);
    }
  },
});

/**
 * Semantic search across workspace documents.
 * Used by the AI agent tools to find relevant context.
 */
export const searchDocuments = internalAction({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
  },
  handler: async (ctx, args) => {
    const results = await rag.search(ctx, {
      namespace: `workspace:${args.workspaceId}`,
      query: args.query,
      limit: 8,
      chunkContext: { before: 1, after: 1 },
    });

    return {
      text: results.text,
      count: results.results.length,
    };
  },
});

// ─── Debug / Test ────────────────────────────────────────────────────────────

/**
 * Test the RAG pipeline by directly inserting sample content and searching for it.
 * Run via Convex dashboard to verify embeddings work end-to-end.
 */
export const testRagPipeline = internalAction({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const testContent =
      "# Kumo Onboarding Guide\n\n" +
      "Welcome to Kumo! This is a project management tool for software teams.\n\n" +
      "## Key Features\n" +
      "1. Issue Tracking with team identifiers (DES, PROD, DEV, QA)\n" +
      "2. Kanban Board View for workflow visualization\n" +
      "3. Cycles for time-boxed iterations\n" +
      "4. Document Management synced with Google Drive\n" +
      "5. AI Chat for workspace Q&A\n\n" +
      "## Team Structure\n" +
      "- Design Team (DES): UI/UX and visual assets\n" +
      "- Product Team (PROD): Requirements and roadmaps\n" +
      "- Dev Team (DEV): Software development\n" +
      "- QA Team (QA): Testing and quality assurance";

    const namespace = `workspace:${args.workspaceId}`;

    console.log("Step 1: Adding test content to RAG index...");
    const addResult = await rag.add(ctx, {
      namespace,
      key: "test-doc-rag-pipeline",
      text: testContent,
      importance: 0.8,
    });
    console.log("Step 2: Content added. Result:", JSON.stringify(addResult));
    console.log("Status:", addResult.status, "Created:", addResult.created);

    const results = await rag.search(ctx, {
      namespace,
      query: "onboarding key features",
      limit: 5,
      chunkContext: { before: 1, after: 1 },
    });

    console.log(`Step 3: Search returned ${results.results.length} results`);
    console.log("Search text:", results.text.slice(0, 500));

    return {
      success: results.results.length > 0,
      resultCount: results.results.length,
      textPreview: results.text.slice(0, 500),
    };
  },
});

// ─── Backfill ─────────────────────────────────────────────────────────────────

/**
 * Backfill RAG index for all existing documents in a workspace.
 * Run this once via the Convex dashboard to index documents that
 * were created before the RAG hooks were added.
 */
export const backfillWorkspaceDocuments = internalAction({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args): Promise<{ total: number; indexed: number; skipped: number }> => {
    const docs: any[] = await ctx.runQuery(
      internal.documents.listByWorkspaceInternal,
      { workspaceId: args.workspaceId },
    );

    console.log(`Backfilling RAG for ${docs.length} documents in workspace ${args.workspaceId}`);

    let indexed = 0;
    let skipped = 0;

    for (const doc of docs) {
      try {
        await ctx.runAction(internal.rag.indexDocument, {
          workspaceId: args.workspaceId,
          documentId: doc._id,
          driveId: doc.driveId,
          name: doc.name,
          mimeType: doc.mimeType,
        });
        indexed++;
        console.log(`✓ Indexed: ${doc.name}`);
      } catch (error) {
        skipped++;
        console.error(`✗ Failed: ${doc.name}`, error);
      }
    }

    console.log(`Backfill complete: ${indexed} indexed, ${skipped} failed`);
    return { total: docs.length, indexed, skipped };
  },
});
