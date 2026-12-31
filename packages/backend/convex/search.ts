/**
 * Workspace-wide search across issues, projects, documents, and comments.
 * Uses Convex built-in search indexes for full-text matching.
 */

import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { withWorkspaceAccess } from "./lib/auth";
import { issueByIdentifier, listedIssueRows } from "./lib/issueReads";
import { snippetOf } from "./lib/snippet";
import { canAccessProject, issueVisibility } from "./lib/visibility";

/** An issue identifier as typed, e.g. "KUMO-54" or "kumo-54". */
const IDENTIFIER = /^[A-Z][A-Z0-9]*-\d+$/i;

/**
 * Search issues by title. An exact identifier match comes first. Applies the
 * issues.list rule: no archived issues, and none from Teams or Projects the
 * caller can't see. Reads search hits until `limit` visible ones are found,
 * so hidden hits don't shorten the list.
 */
export const searchIssues = query({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);

    const limit = args.limit ?? 10;
    const trimmed = args.query.trim();
    if (!trimmed) return [];

    const isVisible = issueVisibility(ctx, user, role);
    const results: Doc<"issues">[] = [];
    const exact = IDENTIFIER.test(trimmed)
      ? await issueByIdentifier(ctx, args.workspaceId, trimmed)
      : null;
    if (exact && (await isVisible(exact))) results.push(exact);

    for await (const issue of ctx.db
      .query("issues")
      .withSearchIndex("search_title", (q) =>
        q.search("title", trimmed).eq("workspaceId", args.workspaceId),
      )) {
      if (results.length >= limit) break;
      if (issue._id !== exact?._id && (await isVisible(issue))) results.push(issue);
    }

    return await listedIssueRows(ctx, results);
  },
});

/**
 * Search projects by name, leaving out archived ones and private ones the
 * caller can't see (canAccessProject).
 */
export const searchProjects = query({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);

    const limit = args.limit ?? 10;
    const trimmed = args.query.trim();
    if (!trimmed) return [];

    const results: Doc<"projects">[] = [];
    for await (const project of ctx.db
      .query("projects")
      .withSearchIndex("search_name", (q) =>
        q.search("name", trimmed).eq("workspaceId", args.workspaceId),
      )) {
      if (results.length >= limit) break;
      if (project.isArchived) continue;
      if (await canAccessProject(ctx, project, user._id, user.platformRole, role)) results.push(project);
    }

    return results.map((project) => ({
      _id: project._id,
      name: project.name,
      status: project.status,
      color: project.color,
      icon: project.icon,
    }));
  },
});

/** Search documents by name. Returns with the name of the folder each is in. */
export const searchDocuments = query({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId);

    const trimmed = args.query.trim();
    if (!trimmed) return [];

    const results = await ctx.db
      .query("documents")
      .withSearchIndex("search_name", (q) =>
        q.search("name", trimmed).eq("workspaceId", args.workspaceId),
      )
      .take(args.limit ?? 10);

    return await Promise.all(
      results.map(async (document) => ({
        _id: document._id,
        name: document.name,
        mimeType: document.mimeType,
        driveUrl: document.driveUrl,
        folderName: document.folderId ? ((await ctx.db.get(document.folderId))?.name ?? null) : null,
      })),
    );
  },
});

/**
 * Search comments by body text, leaving out those on issues searchIssues would
 * leave out. Returns with parent issue context.
 */
export const searchComments = query({
  args: {
    workspaceId: v.id("workspaces"),
    query: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);

    const limit = args.limit ?? 10;
    const trimmed = args.query.trim();
    if (!trimmed) return [];

    const isVisible = issueVisibility(ctx, user, role);
    const results = [];
    for await (const comment of ctx.db
      .query("comments")
      .withSearchIndex("search_body", (q) =>
        q.search("body", trimmed).eq("workspaceId", args.workspaceId),
      )) {
      if (results.length >= limit) break;
      const issue = await ctx.db.get(comment.issueId);
      if (!issue || !(await isVisible(issue))) continue;

      results.push({
        _id: comment._id,
        _creationTime: comment._creationTime,
        snippet: snippetOf(comment.body, trimmed),
        authorName: (await ctx.db.get(comment.authorId))?.name,
        issueId: comment.issueId,
        issueIdentifier: issue.identifier,
        teamId: issue.teamId,
      });
    }

    return results;
  },
});
