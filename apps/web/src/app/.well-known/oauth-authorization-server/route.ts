import { env } from "@kumo-toban/env/web";

/**
 * OAuth authorization server metadata (RFC 8414).
 *
 * The issuer is this app's origin, because the authorize step is user-facing
 * and a convex.site host asking for credentials reads as phishing. A client
 * therefore looks for this document at `{issuer}/.well-known/...` — here, not
 * on Convex, which is where better-auth actually serves it.
 *
 * Proxied rather than redirected: not every OAuth client follows redirects
 * while discovering, and a silent discovery failure surfaces only as
 * "couldn't register", with nothing indicating which fetch failed.
 */
export async function GET() {
  const upstream = await fetch(
    `${env.NEXT_PUBLIC_CONVEX_SITE_URL}/.well-known/oauth-authorization-server`,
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
