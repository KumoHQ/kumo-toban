import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";

import { authComponent, createAuth } from "./auth";

// Unified API router (uses pathPrefix for dynamic path matching)
import { apiGet, apiPost, apiPatch, apiDelete, apiOptions } from "./api/router";

// MCP server for AI agents
import { mcpHandler, mcpOptions } from "./mcp/handler";

import { addExtensionRoutes } from "./extensions/http";

const http = httpRouter();

// ─── Auth Routes ────────────────────────────────────────────────────────────

authComponent.registerRoutes(http, createAuth);
// Convex routes the more specific /api/auth/phone/ prefix here. Keep web registration separate.
authComponent.registerRoutes(http, (ctx) => createAuth(ctx, true));

// ─── OAuth Discovery (RFC 8414 / RFC 9728) ──────────────────────────────────
// better-auth serves these under /api/auth/.well-known/..., but clients fetch
// them from the root of the resource host. Served rather than redirected —
// not every OAuth client follows redirects for metadata, and a silent
// discovery failure is the hardest kind of auth bug to diagnose.

const wellKnown = (betterAuthPath: string) =>
  httpAction(async (_ctx, request) => {
    const origin = new URL(request.url).origin;
    const upstream = await fetch(`${origin}/api/auth${betterAuthPath}`);
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    });
  });

for (const path of [
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
]) {
  http.route({ path, method: "GET", handler: wellKnown(path) });
}

// ─── REST API v1 ────────────────────────────────────────────────────────────
// All /api/v1/workspaces/... routes are handled by a unified router
// that parses the URL path and dispatches to the correct handler.
// This is necessary because Convex httpRouter does exact string matching
// for `path` routes — {param} syntax is NOT supported for pattern matching.

http.route({
  pathPrefix: "/api/v1/workspaces/",
  method: "GET",
  handler: apiGet,
});

http.route({
  pathPrefix: "/api/v1/workspaces/",
  method: "POST",
  handler: apiPost,
});

http.route({
  pathPrefix: "/api/v1/workspaces/",
  method: "PATCH",
  handler: apiPatch,
});

http.route({
  pathPrefix: "/api/v1/workspaces/",
  method: "DELETE",
  handler: apiDelete,
});

http.route({
  pathPrefix: "/api/v1/workspaces/",
  method: "OPTIONS",
  handler: apiOptions,
});

// ─── MCP Server ──────────────────────────────────────────────────────────────
// Stateless MCP endpoint for AI agents (JSON-RPC over Streamable HTTP)

http.route({
  path: "/mcp",
  method: "POST",
  handler: mcpHandler,
});

http.route({
  path: "/mcp",
  method: "OPTIONS",
  handler: mcpOptions,
});

addExtensionRoutes(http);

export default http;
