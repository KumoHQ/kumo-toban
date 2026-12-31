/**
 * REST API HTTP action handlers for projects.
 *
 * Provides CRUD endpoints for projects via Convex HTTP actions.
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

// ─── List Projects ──────────────────────────────────────────────────────────

export async function listProjects(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "projects:read");

    const projects = await ctx.runQuery(internal.api.internal.listProjects, {
      workspaceId: workspaceId as Id<"workspaces">,
      userId: auth.userId,
    });

    return jsonResponse({ data: projects });
  });
}

// ─── Create Project ─────────────────────────────────────────────────────────

export async function createProject(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "projects:write");

    const body = await request.json();

    if (!body.name) {
      return errorResponse("BAD_REQUEST", "name is required", 400);
    }

    const projectId = await ctx.runMutation(internal.api.internal.createProject, {
      workspaceId: workspaceId as Id<"workspaces">,
      userId: auth.userId,
      name: body.name,
      description: body.description,
      icon: body.icon,
      color: body.color,
      status: body.status,
      leadId: body.leadId,
      startDate: body.startDate,
      targetDate: body.targetDate,
      isPrivate: body.isPrivate,
    });

    return jsonResponse({ data: { projectId } }, 201);
  });
}

// ─── Get Project ────────────────────────────────────────────────────────────

export async function getProject(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "projects:read");

    const projectId = parseResourceId(url);

    const project = await ctx.runQuery(internal.api.internal.getProjectById, {
      projectId: projectId as Id<"projects">,
      userId: auth.userId,
    });

    if (!project) {
      throw new ApiError("NOT_FOUND", "Project not found", 404);
    }

    if (project.workspaceId !== workspaceId) {
      throw new ApiError("FORBIDDEN", "Project does not belong to this workspace", 403);
    }

    return jsonResponse({ data: project });
  });
}

// ─── Update Project ─────────────────────────────────────────────────────────

export async function updateProject(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "projects:write");

    const projectId = parseResourceId(url);
    const body = await request.json();

    // Verify project belongs to workspace
    const existing = await ctx.runQuery(internal.api.internal.getProjectById, {
      projectId: projectId as Id<"projects">,
      userId: auth.userId,
    });

    if (!existing) {
      throw new ApiError("NOT_FOUND", "Project not found", 404);
    }

    if (existing.workspaceId !== workspaceId) {
      throw new ApiError("FORBIDDEN", "Project does not belong to this workspace", 403);
    }

    const result = await ctx.runMutation(internal.api.internal.updateProject, {
      projectId: projectId as Id<"projects">,
      userId: auth.userId,
      name: body.name,
      description: body.description,
      icon: body.icon,
      color: body.color,
      status: body.status,
      leadId: body.leadId,
      startDate: body.startDate,
      targetDate: body.targetDate,
      isPrivate: body.isPrivate,
    });

    return jsonResponse({ data: { projectId: result } });
  });
}
