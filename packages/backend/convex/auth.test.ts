/**
 * Run with: bun packages/backend/convex/auth.test.ts
 * The real auth options on an in-memory database: the Expo app signs in with
 * its scheme as origin, other schemes are refused, web OTP sign-in works as
 * before, and an app connecting over MCP gets an account only once
 * its owner allows it.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

const SITE = "https://work.test";
process.env.SITE_URL = SITE;
process.env.CONVEX_SITE_URL = "https://test-deployment.convex.site";
process.env.BETTER_AUTH_SECRET = "auth-test-secret-auth-test-secret-0123";
process.env.RESEND_API_KEY = "test";
process.env.EMAIL_FROM = "Kumo Toban <kumo@example.com>";

// OTP emails are captured instead of sent.
const otps = new Map<string, string>();
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  if (String(input) === "https://api.resend.com/emails") {
    const { from, to, subject, html } = JSON.parse(String(init?.body));
    assert.equal(from, process.env.EMAIL_FROM);
    const code = /^\d{6}/.exec(subject)![0];
    assert.ok(html.includes(`>${code}<`), "the code is in the email as well as its subject");
    otps.set(to, code);
    return new Response("{}");
  }
  return realFetch(input, init);
}) as typeof fetch;

const { appTrustedOrigins, authOptions } = await import("./auth");

assert.deepEqual(appTrustedOrigins(""), []);
assert.deepEqual(appTrustedOrigins("kumotoban://"), ["kumotoban://"]);
assert.deepEqual(appTrustedOrigins(" kumotoban-dev:// ,exp://,exp:,exp:/,"), ["kumotoban-dev://"], "exp: is never trusted");

const tables = ["user", "session", "account", "verification", "jwks", "oauthApplication", "oauthAccessToken", "oauthConsent"];

// A deployment with APP_TRUSTED_ORIGINS set to appOrigins, on a fresh in-memory database.
function deployment(appOrigins: string, phone = false) {
  process.env.APP_TRUSTED_ORIGINS = appOrigins;
  const rows: Record<string, Record<string, unknown>[]> = Object.fromEntries(tables.map((t) => [t, []]));
  const memory = memoryAdapter(rows);
  let beforeCreate: { model: string; run: () => void } | null = null;
  // The Convex adapter flags mutation contexts; without the flag, convex() skips writes as in a query.
  const options = authOptions((opts: Parameters<typeof memory>[0]) => {
    const adapter = memory(opts);
    const create: typeof adapter.create = (data) => {
      if (beforeCreate?.model === data.model) {
        beforeCreate.run();
        beforeCreate = null;
      }
      return adapter.create(data);
    };
    // The Convex adapter gives dates back as numbers.
    const asConvex = <T>(row: T): T => (row && Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.getTime() : v]))) as T;
    const findOne: typeof adapter.findOne = async (data) => asConvex(await adapter.findOne(data)) as never;
    const findMany: typeof adapter.findMany = async (data) => (await adapter.findMany(data)).map(asConvex) as never;
    return { ...adapter, create, findOne, findMany, options: { ...adapter.options!, isRunMutationCtx: true } };
  }, undefined, phone);
  assert.equal(options.plugins[0].id, "expo", "expo() runs first");
  // better-auth skips its origin check when NODE_ENV is "test" (as under bun test) unless told not to.
  const auth = betterAuth({ ...options, advanced: { disableOriginCheck: false } });

  async function call(path: string, init: { headers?: Record<string, string>; body?: unknown } = {}) {
    const res = await auth.handler(
      new Request(`${SITE}${options.basePath}${path}`, {
        method: init.body === undefined ? "GET" : "POST",
        headers: { "content-type": "application/json", ...init.headers },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      }),
    );
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  }

  // Sends an OTP and signs in with it; returns the session cookie.
  async function signIn(email: string, headers: Record<string, string>) {
    const sent = await call("/email-otp/send-verification-otp", { headers, body: { email, type: "sign-in" } });
    assert.equal(sent.status, 200, `send OTP: ${JSON.stringify(sent.body)}`);
    const signedIn = await call("/sign-in/email-otp", { headers, body: { email, otp: otps.get(email) } });
    assert.equal(signedIn.status, 200, `sign in: ${JSON.stringify(signedIn.body)}`);
    const cookie = signedIn.headers.getSetCookie().map((c) => c.split(";")[0]).find((c) => c.includes("better-auth.session_token="));
    assert.ok(cookie, "sign-in sets the session cookie");
    assert.equal((await call("/get-session", { headers: { ...headers, cookie } })).body?.user?.email, email);
    return cookie;
  }

  async function signInAndOut(email: string, headers: Record<string, string>) {
    const cookie = await signIn(email, headers);
    // A POST carrying a cookie must send a trusted origin: this fails without expo().
    const signedOut = await call("/sign-out", { headers: { ...headers, cookie }, body: {} });
    assert.equal(signedOut.status, 200, `sign out: ${JSON.stringify(signedOut.body)}`);
    assert.equal((await call("/get-session", { headers: { ...headers, cookie } })).body, null, "signed out");
  }

  async function assertRefused(scheme: string) {
    const res = await call("/email-otp/send-verification-otp", { headers: { "expo-origin": scheme }, body: { email: "app@test.dev", type: "sign-in" } });
    assert.equal(res.status, 403, `${scheme} is refused`);
    assert.equal(res.body?.code, "INVALID_ORIGIN", scheme);
  }

  /** Runs something once, just before the next row of a table is written. */
  const beforeNext = (model: string, run: () => void) => (beforeCreate = { model, run });

  return { auth, call, signIn, signInAndOut, assertRefused, tables: rows, beforeNext };
}

// A phone must never create an account, including when the user disappears between the two steps.
const phone = deployment("kumotoban://", true);
const mobileHeaders = { "expo-origin": "kumotoban://" };
const firstEmail = "first@test.dev";
const sendPath = "/email-otp/send-verification-otp";
const mobileSend = () => phone.call(sendPath, { headers: mobileHeaders, body: { email: firstEmail, type: "sign-in" } });
assert.equal((await phone.call("/ok")).body.ok, true);
assert.equal((await mobileSend()).status, 200, "do not reveal whether an address is registered");
assert.ok(!otps.has(firstEmail));
assert.equal(phone.tables.user.length, 0);
const passwordSignup = await phone.call("/sign-up/email", {
  headers: mobileHeaders,
  body: { name: "Someone", email: firstEmail, password: "example-password" },
});
assert.ok(passwordSignup.status >= 400 && passwordSignup.status < 500);
assert.equal(phone.tables.user.length, 0);
phone.tables.user.push({ id: "web-user", name: "Sam", email: firstEmail, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() });
// Every failed verification has the same public result, even when a code has
// reached its attempt limit. Test both endpoints on the in-memory adapter.
for (const path of ["/sign-in/email-otp", "/email-otp/check-verification-otp"]) {
  await mobileSend();
  const wrong = otps.get(firstEmail) === "000000" ? "111111" : "000000";
  for (let attempt = 0; attempt < 4; attempt++) {
    const failure = await phone.call(path, { headers: mobileHeaders, body: { email: firstEmail, otp: wrong, type: "sign-in" } });
    assert.equal(failure.status, 400);
    assert.deepEqual(failure.body, { code: "INVALID_OTP", message: "Invalid code" });
  }
}
await phone.signInAndOut(firstEmail, mobileHeaders);
assert.equal(phone.tables.user.length, 1);
otps.delete(firstEmail);
await mobileSend();
assert.ok(otps.get(firstEmail));
phone.tables.user.splice(0);
const gone = await phone.call("/sign-in/email-otp", { headers: mobileHeaders, body: { email: firstEmail, otp: otps.get(firstEmail) } });
assert.equal(gone.status, 400);
assert.equal(phone.tables.user.length, 0, "verification cannot recreate a deleted account");
await phone.assertRefused("kumotoban-dev://");

// The dev deployment.
const dev = deployment(" kumotoban-dev:// ,exp://,");

// Web: the browser sends its Origin.
await dev.signInAndOut("web@test.dev", { origin: SITE });

// The app: no Origin, only expo-origin with the dev scheme this deployment trusts.
await dev.signInAndOut("app@test.dev", { "expo-origin": "kumotoban-dev://" });

// Schemes the dev deployment doesn't trust are refused, Expo Go included.
for (const scheme of ["kumotoban://", "exp://", "exp://192.168.1.5:8081"]) await dev.assertRefused(scheme);

// expo()'s social sign-in proxy redirects to any https URL; it is switched off.
const proxy = await dev.auth.handler(
  new Request(`${SITE}/api/auth/expo-authorization-proxy?authorizationURL=${encodeURIComponent("https://evil.test/?state=x")}`),
);
assert.equal(proxy.status, 404, "no open redirect through /expo-authorization-proxy");

// MCP OAuth, as claude.ai connects: discovery, registration, authorize with the
// web session, the person's answer, PKCE token exchange (docs/adr/0003).
const metadata = await dev.call("/.well-known/oauth-authorization-server");
assert.equal(metadata.body.issuer, SITE);
assert.equal(metadata.body.authorization_endpoint, `${SITE}/api/auth/mcp/authorize`);
const resource = await dev.call("/.well-known/oauth-protected-resource");
assert.equal(resource.body.resource, "https://test-deployment.convex.site/mcp");

const redirect = "http://127.0.0.1:8976/callback";
async function register(redirectUri: string) {
  const client = await dev.call("/mcp/register", {
    headers: { origin: SITE },
    body: { client_name: "auth test", redirect_uris: [redirectUri], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] },
  });
  assert.equal(client.status, 201, `register: ${JSON.stringify(client.body)}`);
  return client.body.client_id as string;
}
const clientId = await register(redirect);

const cookie = await dev.signIn("mcp@test.dev", { origin: SITE });
const verifier = "auth-test-code-verifier-auth-test-code-verifier-0123";
const challenge = createHash("sha256").update(verifier).digest("base64url");
const authorizeQuery = (extra: Record<string, string> = {}, client = clientId, redirectUri = redirect) =>
  new URLSearchParams({ response_type: "code", client_id: client, redirect_uri: redirectUri, scope: "openid profile email offline_access", state: "s", code_challenge: challenge, code_challenge_method: "S256", ...extra });

// Asks for access as the app does; returns the code of the consent page it must lead to.
async function ask(query: URLSearchParams) {
  const res = await dev.auth.handler(new Request(`${SITE}/api/auth/mcp/authorize?${query}`, { headers: { cookie } }));
  const location = new URL(res.headers.get("location") ?? "", SITE);
  assert.equal(`${location.origin}${location.pathname}`, `${SITE}/auth/connect`, `the person is asked first: ${query}`);
  return location.searchParams.get("consent_code")!;
}
async function requestToken(body: Record<string, unknown>) {
  const res = await dev.auth.handler(
    new Request(`${SITE}/api/auth/mcp/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_id: clientId, ...body }),
    }),
  );
  return { status: res.status, body: await res.json() };
}
const exchange = (code: unknown) => requestToken({ grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier });
const refresh = (refreshToken: string) => requestToken({ grant_type: "refresh_token", refresh_token: refreshToken });
const details = (code: string, headers: Record<string, string>) => dev.call(`/mcp/consent?${new URLSearchParams({ code })}`, { headers });
const answer = (code: string | undefined, accept: boolean, headers: Record<string, string>) =>
  dev.call("/oauth2/consent", { headers: { origin: SITE, ...headers }, body: { accept, consent_code: code } });

// Whatever the app sends, the person is asked.
for (const prompt of ["none", "login", "consent", "login consent"]) await ask(authorizeQuery({ prompt }));
const twice = authorizeQuery({ prompt: "consent" });
twice.append("prompt", "none");
await ask(twice);

const asked = await ask(authorizeQuery());
assert.deepEqual((await details(asked, { cookie })).body, { app: "auth test", returnsTo: "http://127.0.0.1:8976", email: "mcp@test.dev" });
for (const code of [asked, [asked]]) {
  const early = await exchange(code);
  assert.equal(early.status, 400, "no token before the person answers");
  assert.equal(early.body.error, "invalid_grant");
}

// Only the person it asks can read or answer it.
const other = await dev.signIn("other@test.dev", { origin: SITE });
for (const headers of [{}, { cookie: other }] as Record<string, string>[]) {
  assert.notEqual((await details(asked, headers)).status, 200, "not readable by others");
  assert.notEqual((await answer(asked, true, headers)).status, 200, "nor answerable");
}
assert.notEqual((await answer(undefined, true, { cookie })).status, 200, "an answer names its request");
assert.equal((await details("sign-in-otp-mcp@test.dev", { cookie })).status, 404, "other one-time values are not requests");

// No: the app is told so, and the request is over.
const refused = await ask(authorizeQuery());
assert.match((await answer(refused, false, { cookie })).body.redirectURI, /^http:\/\/127\.0\.0\.1:8976\/callback\?error=access_denied/);
assert.equal((await details(refused, { cookie })).status, 404);
assert.notEqual((await exchange(refused)).status, 200);

// Yes: the app gets a new code, which it exchanges for a token.
const allowed = await answer(asked, true, { cookie });
assert.equal(allowed.status, 200, JSON.stringify(allowed.body));
const back = new URL(allowed.body.redirectURI);
assert.equal(`${back.origin}${back.pathname}`, redirect);
assert.equal(back.searchParams.get("state"), "s");
assert.notEqual((await exchange(asked)).status, 200, "the consent page's code never works");
const token = await exchange(back.searchParams.get("code"));
assert.equal(token.status, 200, `token: ${JSON.stringify(token.body)}`);
assert.equal(token.body.token_type, "Bearer");
const sessionOf = (accessToken: string) => dev.auth.api.getMcpSession({ headers: new Headers({ authorization: `Bearer ${accessToken}` }) });
assert.ok((await sessionOf(token.body.access_token))?.userId, "the access token resolves to the user");
await ask(authorizeQuery()); // Having said yes before doesn't skip the question.

// The person sees the apps that can use their account, and nobody else's.
const apps = (headers: Record<string, string>) => dev.call("/mcp/apps", { headers });
const disconnect = (client: string, headers: Record<string, string>) =>
  dev.call("/mcp/apps/disconnect", { headers: { origin: SITE, ...headers }, body: { clientId: client } });
const [app, ...rest] = (await apps({ cookie })).body;
assert.deepEqual(rest, []);
assert.deepEqual([app.clientId, app.name, app.returnsTo], [clientId, "auth test", ["http://127.0.0.1:8976"]]);
for (const at of [app.connectedAt, app.lastActiveAt]) assert.ok(Math.abs(Date.now() - at) < 60_000);
assert.deepEqual((await apps({ cookie: other })).body, []);
assert.equal((await apps({})).status, 401);
assert.equal((await disconnect(clientId, {})).status, 401);
assert.equal((await disconnect(clientId, { cookie, origin: "https://evil.test" })).status, 403, "not from another site");

// Only its owner disconnects an app.
assert.equal((await disconnect(clientId, { cookie: other })).status, 200);
const renewed = await refresh(token.body.refresh_token);
assert.equal(renewed.status, 200, JSON.stringify(renewed.body));
assert.ok((await sessionOf(renewed.body.access_token))?.userId);

// A disconnected app can do nothing more, with a code it had not used yet either.
const allow = async () => new URL((await answer(await ask(authorizeQuery()), true, { cookie })).body.redirectURI).searchParams.get("code");
const unused = await allow();
assert.equal((await disconnect(clientId, { cookie })).status, 200);
assert.deepEqual((await apps({ cookie })).body, []);
for (const { access_token, refresh_token } of [token.body, renewed.body]) {
  assert.equal(await sessionOf(access_token), null);
  assert.equal((await refresh(refresh_token)).body.error, "invalid_grant");
}

// It can be connected again, which does not bring the old code back. It is listed before it uses the new one.
const newer = await allow();
assert.equal((await exchange(unused)).body.error, "invalid_grant");
assert.deepEqual((await apps({ cookie })).body.map((a: { clientId: string }) => a.clientId), [clientId]);
assert.deepEqual((await apps({ cookie: other })).body, []);
const again = await exchange(newer);
assert.equal(again.status, 200);

// Nor can it do anything when it asks for a token at the moment it is disconnected.
const code = await allow();
for (const askNow of [() => refresh(again.body.refresh_token), () => exchange(code)]) {
  dev.beforeNext("oauthAccessToken", () => {
    dev.tables.oauthConsent.length = dev.tables.oauthAccessToken.length = 0;
  });
  assert.equal((await askNow()).body.error, "invalid_grant");
  assert.equal(dev.tables.oauthAccessToken.length, 0);
}

// A disconnect takes every token.
await exchange(await allow());
const [row] = dev.tables.oauthAccessToken;
dev.tables.oauthAccessToken.push(...Array.from({ length: 1200 }, (_, i) => ({ ...row, id: `t${i}`, accessToken: `t${i}`, refreshToken: `t${i}` })));
assert.equal((await disconnect(clientId, { cookie })).status, 200);
assert.equal(dev.tables.oauthAccessToken.length, 0, "however many it holds");

// Tokens that can no longer be renewed are not a connection, and the next renewal clears them.
const fresh = await exchange(await allow());
dev.tables.oauthAccessToken.push({ ...row, id: "old", accessToken: "old", refreshToken: "old", refreshTokenExpiresAt: new Date(Date.now() - 1000) });
assert.equal((await refresh(fresh.body.refresh_token)).status, 200);
assert.deepEqual(dev.tables.oauthAccessToken.map((r) => r.accessToken === "old"), [false, false]);
for (const r of dev.tables.oauthAccessToken) r.refreshTokenExpiresAt = new Date(Date.now() - 1000);
assert.deepEqual((await apps({ cookie })).body, []);

// Signed out: signing in with the app's request waiting doesn't answer it either.
const signedOut = await dev.auth.handler(new Request(`${SITE}/api/auth/mcp/authorize?${authorizeQuery()}`));
assert.match(signedOut.headers.get("location") ?? "", /^\/auth\/sign-in\?/);
const waiting = signedOut.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
await dev.call("/email-otp/send-verification-otp", { headers: { origin: SITE }, body: { email: "mcp@test.dev", type: "sign-in" } });
const signInFromApp = await dev.auth.handler(
  new Request(`${SITE}/api/auth/sign-in/email-otp`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: SITE, cookie: waiting },
    body: JSON.stringify({ email: "mcp@test.dev", otp: otps.get("mcp@test.dev") }),
  }),
);
assert.doesNotMatch(signInFromApp.headers.get("location") ?? "", /127\.0\.0\.1|[?&]code=/, "no code for the app");

// The plugin stores redirect URIs joined by commas, so one can smuggle in an address that runs code. The page never offers it.
const smuggled = "javascript:alert(1)";
const smuggler = await register(`https://app.test/callback,${smuggled}`);
const trap = await ask(authorizeQuery({}, smuggler, smuggled));
assert.equal((await details(trap, { cookie })).status, 404);
assert.notEqual((await answer(trap, true, { cookie })).status, 200);

// The prod deployment: its own scheme works, the dev scheme is refused.
const prod = deployment("kumotoban://");
await prod.signInAndOut("app@test.dev", { "expo-origin": "kumotoban://" });
await prod.assertRefused("kumotoban-dev://");

// A deployment with APP_TRUSTED_ORIGINS unset trusts no app scheme, but the web still signs in.
const unset = deployment("");
await unset.assertRefused("kumotoban-dev://");
await unset.assertRefused("kumotoban://");
await unset.signInAndOut("web@test.dev", { origin: SITE });

globalThis.fetch = realFetch;
delete process.env.APP_TRUSTED_ORIGINS;
console.log("auth: all passed");
