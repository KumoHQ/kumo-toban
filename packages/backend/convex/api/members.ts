/**
 * REST API HTTP action handlers for workspace members.
 *
 * Provides list endpoint for workspace members via Convex HTTP actions.
 * Authentication is via API key (Bearer token).
 */

import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  authenticateApiKey,
  jsonResponse,
  parseWorkspaceId,
  checkScope,
  validateWorkspaceAccess,
  withErrorHandling,
} from "./helpers";

// ─── List Members ───────────────────────────────────────────────────────────

export async function listMembers(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    const url = new URL(request.url);
    const auth = await authenticateApiKey(ctx, request);
    const workspaceId = parseWorkspaceId(url);
    validateWorkspaceAccess(auth, workspaceId);
    checkScope(auth.scopes, "members:read");

    const members = await ctx.runQuery(internal.api.internal.listMembers, {
      workspaceId: workspaceId as Id<"workspaces">,
    });

    return jsonResponse({ data: members });
  });
}
