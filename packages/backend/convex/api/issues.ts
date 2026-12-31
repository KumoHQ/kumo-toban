/**
 * REST API HTTP action handlers for issues.
 *
 * Provides CRUD endpoints for issues via Convex HTTP actions.
 * Authentication is via API key (Bearer token).
 */

import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  authenticateApiKey,
  jsonResponse,
  errorResponse,
  parseWorkspaceId,
  parseResourceId,
  validateWorkspaceAccess,
  withErrorHandling,
  ApiError,
} from "./helpers";

// ─── List Issues ────────────────────────────────────────────────────────────

export async function listIssues(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "issues:read");

    // Parse optional filters from query params
    const teamId = url.searchParams.get("teamId") ?? undefined;
    const projectId = url.searchParams.get("projectId") ?? undefined;
    const status = url.searchParams.get("status") ?? undefined;
    const priority = url.searchParams.get("priority") ?? undefined;
    const assigneeId = url.searchParams.get("assigneeId") ?? undefined;

    const issues = await ctx.runQuery(internal.api.internal.listIssues, {
      workspaceId: workspaceId as Id<"workspaces">,
      userId: auth.userId,
      teamId: teamId ? (teamId as Id<"teams">) : undefined,
      projectId: projectId ? (projectId as Id<"projects">) : undefined,
      status,
      priority,
      assigneeId: assigneeId ? (assigneeId as Id<"users">) : undefined,
    });

    return jsonResponse({ data: issues });
  });
}

// ─── Create Issue ───────────────────────────────────────────────────────────

export async function createIssue(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "issues:write");

    const body = await request.json();

    if (!body.teamId || !body.title) {
      return errorResponse(
        "BAD_REQUEST",
        "teamId and title are required",
        400,
      );
    }

    // The acting user is on the auth object now, for both credentials.

    const result = await ctx.runMutation(internal.api.internal.createIssue, {
      workspaceId: workspaceId as Id<"workspaces">,
      teamId: body.teamId as Id<"teams">,
      title: body.title,
      description: body.description,
      priority: body.priority,
      assigneeId: body.assigneeId,
      projectId: body.projectId,
      milestoneId: body.milestoneId,
      parentIssueId: body.parentIssueId,
      dueDate: body.dueDate,
      estimate: body.estimate,
      labelIds: body.labelIds,
      creatorId: auth.userId,
    });

    return jsonResponse({ data: result }, 201);
  });
}

// ─── Get Issue ──────────────────────────────────────────────────────────────

export async function getIssue(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "issues:read");

    const issueId = parseResourceId(url);

    const issue = await ctx.runQuery(internal.api.internal.getIssueById, {
      issueId: issueId as Id<"issues">,
      userId: auth.userId,
    });

    if (!issue) {
      throw new ApiError("NOT_FOUND", "Issue not found", 404);
    }

    // Verify issue belongs to the authenticated workspace
    if (issue.workspaceId !== workspaceId) {
      throw new ApiError("FORBIDDEN", "Issue does not belong to this workspace", 403);
    }

    return jsonResponse({ data: issue });
  });
}

// ─── Update Issue ───────────────────────────────────────────────────────────

export async function updateIssue(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "issues:write");

    const issueId = parseResourceId(url);
    const body = await request.json();

    // Verify issue exists and belongs to workspace
    const existing = await ctx.runQuery(internal.api.internal.getIssueById, {
      issueId: issueId as Id<"issues">,
      userId: auth.userId,
    });

    if (!existing) {
      throw new ApiError("NOT_FOUND", "Issue not found", 404);
    }

    if (existing.workspaceId !== workspaceId) {
      throw new ApiError("FORBIDDEN", "Issue does not belong to this workspace", 403);
    }

    const result = await ctx.runMutation(internal.api.internal.updateIssue, {
      issueId: issueId as Id<"issues">,
      title: body.title,
      description: body.description,
      status: body.status,
      priority: body.priority,
      assigneeId: body.assigneeId,
      projectId: body.projectId,
      milestoneId: body.milestoneId,
      dueDate: body.dueDate,
      estimate: body.estimate,
      actorId: auth.userId,
    });

    return jsonResponse({ data: { issueId: result } });
  });
}

// ─── Delete Issue ───────────────────────────────────────────────────────────

export async function deleteIssue(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "issues:write");

    const issueId = parseResourceId(url);

    // Verify issue exists and belongs to workspace
    const existing = await ctx.runQuery(internal.api.internal.getIssueById, {
      issueId: issueId as Id<"issues">,
      userId: auth.userId,
    });

    if (!existing) {
      throw new ApiError("NOT_FOUND", "Issue not found", 404);
    }

    if (existing.workspaceId !== workspaceId) {
      throw new ApiError("FORBIDDEN", "Issue does not belong to this workspace", 403);
    }

    await ctx.runMutation(internal.api.internal.deleteIssue, {
      issueId: issueId as Id<"issues">,
      userId: auth.userId,
    });

    return jsonResponse({ data: null }, 204);
  });
}
