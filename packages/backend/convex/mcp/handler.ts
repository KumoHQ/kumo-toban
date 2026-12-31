/**
 * MCP Server handler.
 *
 * Implements the Model Context Protocol (MCP) over Streamable HTTP transport.
 * Single stateless POST endpoint that handles JSON-RPC 2.0 requests.
 *
 * Protocol version: 2025-03-26
 * Transport: Streamable HTTP (application/json responses, no SSE)
 */

import { httpAction } from "../_generated/server";
import { authenticateApiKey, type ApiAuth } from "../api/helpers";
import { authComponent, createAuth } from "../auth";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import { MCP_TOOLS } from "./tools";
import { executeTool } from "./executor";

const PROTOCOL_VERSION = "2025-03-26";

const SERVER_INFO = {
  name: "kumo-toban",
  version: "1.0.0",
};

const MCP_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

// ─── JSON-RPC Helpers ─────────────────────────────────────────────────────────

function jsonRpcResponse(id: unknown, result: unknown): Response {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id, result }),
    { status: 200, headers: MCP_HEADERS },
  );
}

function jsonRpcError(
  id: unknown,
  code: number,
  message: string,
): Response {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }),
    { status: 200, headers: MCP_HEADERS },
  );
}

/**
 * Resolve an OAuth access token to the acting user.
 *
 * A Grant carries whatever its approver can do (docs/adr/0003), so scopes are
 * "*" and no workspace is bound — every tool names its workspace explicitly,
 * exactly as an account-level API key does.
 *
 * better-auth identifies users by its own id, while the app keys users by
 * email, so the token is resolved through the email in between.
 */
async function authenticateGrant(
  ctx: ActionCtx,
  request: Request,
): Promise<ApiAuth | null> {
  const session = await createAuth(ctx).api.getMcpSession({
    headers: request.headers,
  });
  if (!session?.userId) return null;

  const authUser = await authComponent.getAnyUserById(ctx, session.userId);
  if (!authUser?.email) {
    throw new Error("Could not resolve the account for this token");
  }

  const user = await ctx.runQuery(internal.api.internal.getUserByEmail, {
    email: authUser.email,
  });
  if (!user) {
    throw new Error("Could not resolve the account for this token");
  }

  return { workspaceId: undefined, scopes: ["*"], userId: user._id };
}

/**
 * RFC 9728 challenge. Without this a client has no way to discover where to
 * authenticate, and simply sees a failure.
 */
function unauthorized(request: Request): Response {
  const origin = new URL(request.url).origin;
  return new Response(null, {
    status: 401,
    headers: {
      ...MCP_HEADERS,
      "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
    },
  });
}

// ─── MCP Handler ──────────────────────────────────────────────────────────────

export const mcpHandler = httpAction(async (ctx, request) => {
  // Two credentials are accepted: a km_ API key, or an OAuth access token from
  // a Grant. Clients that cannot send a header at all get the RFC 9728
  // challenge below so they can discover the authorization server.
  let auth: ApiAuth | null;
  const header = request.headers.get("Authorization");

  if (!header) {
    return unauthorized(request);
  }

  try {
    auth = header.includes("Bearer km_")
      ? await authenticateApiKey(ctx, request)
      : await authenticateGrant(ctx, request);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Authentication failed";
    return jsonRpcError(null, -32603, message);
  }
  // Its token expired or its owner disconnected it: this tells the app to ask for a new one.
  if (!auth) return unauthorized(request);

  // Parse JSON body
  let body: {
    jsonrpc?: string;
    id?: unknown;
    method?: string;
    params?: Record<string, unknown>;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonRpcError(null, -32700, "Parse error: invalid JSON");
  }

  // Validate JSON-RPC envelope
  if (body.jsonrpc !== "2.0") {
    return jsonRpcError(
      body.id ?? null,
      -32600,
      "Invalid request: jsonrpc must be '2.0'",
    );
  }

  const { id, method, params } = body;

  // Route by method
  switch (method) {
    // ─── Initialize ───────────────────────────────────────────────────

    case "initialize": {
      return jsonRpcResponse(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {
          tools: {},
        },
        serverInfo: SERVER_INFO,
      });
    }

    // ─── Initialized notification ─────────────────────────────────────

    case "notifications/initialized": {
      // Notification — no response body
      return new Response(null, { status: 202, headers: MCP_HEADERS });
    }

    // ─── Ping ─────────────────────────────────────────────────────────

    case "ping": {
      return jsonRpcResponse(id, {});
    }

    // ─── List Tools ───────────────────────────────────────────────────

    case "tools/list": {
      return jsonRpcResponse(id, { tools: MCP_TOOLS });
    }

    // ─── Call Tool ────────────────────────────────────────────────────

    case "tools/call": {
      const toolName = params?.name as string | undefined;
      const toolArgs =
        (params?.arguments as Record<string, unknown>) ?? {};

      if (!toolName) {
        return jsonRpcError(
          id,
          -32602,
          "Invalid params: missing tool name",
        );
      }

      // Check tool exists
      const toolExists = MCP_TOOLS.some((t) => t.name === toolName);
      if (!toolExists) {
        return jsonRpcError(
          id,
          -32602,
          `Invalid params: unknown tool '${toolName}'`,
        );
      }

      const result = await executeTool(ctx, auth, toolName, toolArgs);
      return jsonRpcResponse(id, result);
    }

    // ─── Unknown method ───────────────────────────────────────────────

    default: {
      return jsonRpcError(
        id ?? null,
        -32601,
        `Method not found: ${method}`,
      );
    }
  }
});

// ─── CORS Preflight ───────────────────────────────────────────────────────────

export const mcpOptions = httpAction(async () => {
  return new Response(null, { status: 204, headers: MCP_HEADERS });
});
