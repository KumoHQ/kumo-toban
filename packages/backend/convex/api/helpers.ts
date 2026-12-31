/**
 * REST API helper functions.
 *
 * Provides authentication, response formatting, pagination parsing,
 * and scope checking for Convex HTTP actions.
 */

import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ApiAuth {
  workspaceId: Id<"workspaces"> | undefined;
  scopes: string[];
  /**
   * Who is acting. Workspace access has always resolved through the API key's
   * creator, so both credentials now answer that question directly — an OAuth
   * Grant has no key to indirect through. See docs/adr/0003.
   */
  userId: Id<"users">;
  /** Absent for OAuth Grants, which are not API keys. */
  apiKeyId?: Id<"apiKeys">;
}

// ─── Authentication ─────────────────────────────────────────────────────────

/**
 * Extract Bearer token from Authorization header, hash it, look up in apiKeys
 * table, and return workspace and scope info. Throws if invalid.
 */
export async function authenticateApiKey(
  ctx: ActionCtx,
  request: Request,
): Promise<ApiAuth> {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    throw new ApiError("UNAUTHORIZED", "Missing Authorization header", 401);
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") {
    throw new ApiError(
      "UNAUTHORIZED",
      "Authorization header must use Bearer scheme",
      401,
    );
  }

  const apiKey = parts[1];
  if (!apiKey || !apiKey.startsWith("km_")) {
    throw new ApiError("UNAUTHORIZED", "Invalid API key format", 401);
  }

  // Hash the key with SHA-256
  const encoder = new TextEncoder();
  const data = encoder.encode(apiKey);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const keyHash = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");

  // Look up the API key by hash
  const result = await ctx.runQuery(
    internal.apiKeys.getByHash,
    { keyHash },
  );

  if (!result) {
    throw new ApiError("UNAUTHORIZED", "Invalid API key", 401);
  }

  // Update lastUsedAt
  await ctx.runMutation(internal.apiKeys.updateLastUsed, {
    apiKeyId: result._id,
  });

  return {
    workspaceId: result.workspaceId,
    scopes: result.scopes,
    userId: result.createdById,
    apiKeyId: result._id,
  };
}

// ─── Response Helpers ───────────────────────────────────────────────────────

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Content-Type": "application/json",
};

/**
 * Create a JSON Response with proper headers.
 */
export function jsonResponse(
  data: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: CORS_HEADERS,
  });
}

/**
 * Create an error JSON Response.
 */
export function errorResponse(
  code: string,
  message: string,
  status: number,
): Response {
  return new Response(
    JSON.stringify({ error: { code, message } }),
    {
      status,
      headers: CORS_HEADERS,
    },
  );
}

/**
 * Handle CORS preflight requests.
 */
export function corsPreflightResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

// ─── Pagination ─────────────────────────────────────────────────────────────

export interface PaginationParams {
  cursor?: string;
  limit: number;
}

/**
 * Extract cursor and limit from URL search params.
 */
export function parsePagination(url: URL): PaginationParams {
  const cursor = url.searchParams.get("cursor") ?? undefined;
  const limitStr = url.searchParams.get("limit");
  const limit = limitStr ? Math.min(Math.max(parseInt(limitStr, 10), 1), 100) : 50;

  return { cursor, limit };
}

// ─── Scope Checking ─────────────────────────────────────────────────────────

/**
 * Verify API key has the required scope.
 * Scopes follow "resource:action" pattern, e.g. "issues:read", "issues:write".
 * A wildcard scope "*" grants all access.
 */
export function checkScope(scopes: string[], required: string): void {
  if (scopes.includes("*") || scopes.includes(required)) {
    return;
  }

  // Check for resource-level wildcard, e.g. "issues:*" matches "issues:read"
  const [resource] = required.split(":");
  if (scopes.includes(`${resource}:*`)) {
    return;
  }

  throw new ApiError(
    "FORBIDDEN",
    `API key does not have the required scope: ${required}`,
    403,
  );
}

// ─── Path Parsing ───────────────────────────────────────────────────────────

/**
 * Extract path parameters from a URL path.
 * Expects: /api/v1/workspaces/{workspaceId}/...
 */
export function parseWorkspaceId(url: URL): string {
  const pathParts = url.pathname.split("/").filter(Boolean);
  // api / v1 / workspaces / {workspaceId} / ...
  // 0     1    2            3
  const workspaceId = pathParts[3];
  if (!workspaceId) {
    throw new ApiError("BAD_REQUEST", "Missing workspaceId in path", 400);
  }
  return workspaceId;
}

/**
 * Extract a resource ID from the path.
 * Expects: /api/v1/workspaces/{workspaceId}/{resource}/{resourceId}
 */
export function parseResourceId(url: URL): string {
  const pathParts = url.pathname.split("/").filter(Boolean);
  // api / v1 / workspaces / {workspaceId} / {resource} / {resourceId}
  // 0     1    2            3               4             5
  const resourceId = pathParts[5];
  if (!resourceId) {
    throw new ApiError("BAD_REQUEST", "Missing resource ID in path", 400);
  }
  return resourceId;
}

// ─── Error Handling ─────────────────────────────────────────────────────────

export class ApiError extends Error {
  code: string;
  statusCode: number;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Wrap an HTTP action handler with error handling.
 */
export async function withErrorHandling(
  fn: () => Promise<Response>,
): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ApiError) {
      return errorResponse(error.code, error.message, error.statusCode);
    }

    // ConvexError or generic errors
    const message =
      error instanceof Error ? error.message : "Internal server error";

    // Map common Convex errors
    if (message.includes("not found") || message.includes("Not found")) {
      return errorResponse("NOT_FOUND", message, 404);
    }
    if (
      message.includes("Access denied") ||
      message.includes("Not authenticated")
    ) {
      return errorResponse("UNAUTHORIZED", message, 401);
    }
    if (message.includes("Insufficient permissions")) {
      return errorResponse("FORBIDDEN", message, 403);
    }

    return errorResponse("INTERNAL_ERROR", message, 500);
  }
}

/**
 * Check the key's owner still has the role this call needs: any role to read, more than a
 * viewer's to change something. Scopes only narrow that: a key never does more than its
 * owner may do today, and nothing once they left the workspace.
 *
 * shortcut: read just before the change, not in its transaction, so a role lost within that
 * instant still counts for the label, milestone and comment edits; the other internal mutations
 * check again themselves (sightOf). Add it to those if that ever matters.
 */
export async function checkRole(
  ctx: ActionCtx,
  auth: ApiAuth,
  workspaceId: Id<"workspaces">,
  writes: boolean,
): Promise<void> {
  const role = await ctx.runQuery(internal.api.internal.workspaceRole, { userId: auth.userId, workspaceId });
  if (!role) {
    throw new ApiError("FORBIDDEN", "The owner of this API key is no longer in the workspace", 403);
  }
  if (writes && role === "viewer") {
    throw new ApiError("FORBIDDEN", 'Insufficient permissions: requires "member" role', 403);
  }
}

/**
 * Validate that the key belongs to the path workspace and has the scope, and its owner the role.
 * User-level keys (no workspaceId) cannot access the REST API — they must use MCP.
 */
export async function validateWorkspaceAccess(
  ctx: ActionCtx,
  auth: ApiAuth,
  pathWorkspaceId: string,
  scope: string,
): Promise<void> {
  if (!auth.workspaceId) {
    throw new ApiError(
      "FORBIDDEN",
      "Account-level API keys cannot access the REST API. Use the MCP endpoint instead.",
      403,
    );
  }
  if (auth.workspaceId !== pathWorkspaceId) {
    throw new ApiError(
      "FORBIDDEN",
      "API key does not have access to this workspace",
      403,
    );
  }
  checkScope(auth.scopes, scope);
  await checkRole(ctx, auth, auth.workspaceId, !scope.endsWith(":read"));
}
