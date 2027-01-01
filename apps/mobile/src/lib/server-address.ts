/** A self-hosted Docker install serves the web app, auth and Convex on one HTTPS origin. */
export function serverOrigin(input: string): string | null {
  const value = input.trim().replace(/^https:\/\//i, "").replace(/\/+$/, "");
  // Reject credentials, paths (including /..), encoded delimiters and ambiguous URL forms
  // before the URL parser can silently rewrite the address the person entered.
  if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d{1,5})?$/i.test(value)) return null;
  try {
    const url = new URL(`https://${value}`);
    if (url.port === "0" || url.hostname.length > 253) return null;
    if (!url.hostname.startsWith("[")) {
      if (url.hostname !== value.split(":")[0].toLowerCase()) return null;
      if (url.hostname.split(".").some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/** Require the existing-account-only phone endpoint, then check Toban's phone query.
 * Signed out it returns an empty array. Neither request carries credentials. */
export async function checkServer(origin: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const options = { credentials: "omit", signal: controller.signal } as const;
    const auth = await fetch(`${origin}/api/auth/phone/ok`, options);
    if (!auth.ok || new URL(auth.url).origin !== origin || (await auth.json())?.ok !== true) return false;
    const response = await fetch(`${origin}/api/query`, {
      ...options,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "workspaces:listForPhone", args: {}, format: "json" }),
    });
    if (!response.ok || new URL(response.url).origin !== origin) return false;
    const result = await response.json();
    return result?.status === "success" && Array.isArray(result.value) && result.value.length === 0;
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
