/**
 * REST API HTTP action handlers for teams.
 *
 * Provides read-only endpoints for teams via Convex HTTP actions.
 * Authentication is via API key (Bearer token).
 */

import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  authenticateApiKey,
  jsonResponse,
  parseWorkspaceId,
  parseResourceId,
  validateWorkspaceAccess,
  withErrorHandling,
  ApiError,
} from "./helpers";

// ─── List Teams ─────────────────────────────────────────────────────────────

export async function listTeams(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "teams:read");

    const teams = await ctx.runQuery(internal.api.internal.listTeams, {
      workspaceId: workspaceId as Id<"workspaces">,
      userId: auth.userId,
    });

    return jsonResponse({ data: teams });
  });
}

// ─── Get Team ───────────────────────────────────────────────────────────────

export async function getTeam(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    await validateWorkspaceAccess(ctx, auth, workspaceId, "teams:read");

    const teamId = parseResourceId(url);

    const team = await ctx.runQuery(internal.api.internal.getTeamById, {
      teamId: teamId as Id<"teams">,
      userId: auth.userId,
    });

    if (!team) {
      throw new ApiError("NOT_FOUND", "Team not found", 404);
    }

    if (team.workspaceId !== workspaceId) {
      throw new ApiError("FORBIDDEN", "Team does not belong to this workspace", 403);
    }

    return jsonResponse({ data: team });
  });
}
