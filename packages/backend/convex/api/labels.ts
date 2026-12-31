/**
 * REST API HTTP action handlers for labels.
 *
 * Provides list and create endpoints for labels via Convex HTTP actions.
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
  validateWorkspaceAccess,
  withErrorHandling,
} from "./helpers";

// ─── List Labels ────────────────────────────────────────────────────────────

export async function listLabels(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "labels:read");

    const teamId = url.searchParams.get("teamId") ?? undefined;

    const labels = await ctx.runQuery(internal.api.internal.listLabels, {
      workspaceId: workspaceId as Id<"workspaces">,
      userId: auth.userId,
      teamId: teamId ? (teamId as Id<"teams">) : undefined,
    });

    return jsonResponse({ data: labels });
  });
}

// ─── Create Label ───────────────────────────────────────────────────────────

export async function createLabel(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "labels:write");

    const body = await request.json();

    if (!body.name || !body.color) {
      return errorResponse(
        "BAD_REQUEST",
        "name and color are required",
        400,
      );
    }

    const labelId = await ctx.runMutation(internal.api.internal.createLabel, {
      workspaceId: workspaceId as Id<"workspaces">,
      userId: auth.userId,
      name: body.name,
      color: body.color,
      teamId: body.teamId,
    });

    return jsonResponse({ data: { labelId } }, 201);
  });
}
