import { env } from "@kumo-toban/env/web";

/**
 * OAuth protected resource metadata (RFC 9728).
 *
 * The resource is the MCP endpoint on Convex, so a client that reached it via
 * the 401 challenge fetches this from Convex directly. Served here too because
 * some clients probe the authorization server's origin as well, and a 404
 * during discovery is indistinguishable from the server not supporting OAuth.
 */
export async function GET() {
  const upstream = await fetch(
    `${env.NEXT_PUBLIC_CONVEX_SITE_URL}/.well-known/oauth-protected-resource`,
    { cache: "no-store" },
  );

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    },
  });
}
