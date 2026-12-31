import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { z } from "zod";

type Ctx = Parameters<typeof getSessionFromCtx>[0];
type AppRequest = { clientId: string; redirectURI: string; userId: string; requireConsent: boolean };
/** Dates are numbers, as the Convex adapter gives them back. */
type AppToken = { id: string; clientId: string; userId: string; accessTokenExpiresAt: number; refreshTokenExpiresAt: number; scopes: string; createdAt: number };

const TOKENS = "oauthAccessToken";
const CONSENTS = "oauthConsent";
const CODES = "verification";
/** The adapter stops at 100 unless told. */
const ALL = Number.MAX_SAFE_INTEGER;

async function signedIn(ctx: Ctx) {
  const session = await getSessionFromCtx(ctx);
  if (!session) throw new APIError("UNAUTHORIZED", { message: "Sign in first" });
  return session;
}

/** The name an app chose. Nobody has checked it. */
async function appOf(ctx: Ctx, clientId: string) {
  const client = await ctx.context.adapter.findOne<{ name?: string; redirectUrls: string }>({
    model: "oauthApplication",
    where: [{ field: "clientId", value: clientId }],
  });
  return { client, name: client?.name?.slice(0, 80) || "An app" };
}

/**
 * Every token apps hold for someone. An app in use gets one each hour. It is
 * looked up by person alone: with a second condition the Convex adapter reads
 * the whole table.
 */
const tokensFor = (ctx: Ctx, userId: string) =>
  ctx.context.adapter.findMany<AppToken>({ model: TOKENS, where: [{ field: "userId", value: userId }], limit: ALL });

/** The codes someone's yes gave to apps that have not exchanged them yet. Each one lives 10 minutes. */
async function unusedCodesFor(ctx: Ctx, userId: string) {
  const live = await ctx.context.adapter.findMany<{ id: string; value: string }>({
    model: CODES,
    where: [{ field: "expiresAt", operator: "gt", value: new Date() }],
    limit: ALL,
  });
  return live.flatMap(({ id, value }) => {
    const request = parseRequest(value);
    return request?.userId === userId && !request.requireConsent ? [{ id, clientId: request.clientId }] : [];
  });
}

/** Deletes the first 500, as one transaction can only do so much. */
const deleteRows = (ctx: Ctx, model: string, rows: { id: string }[]) =>
  ctx.context.adapter.deleteMany({ model, where: [{ field: "id", operator: "in", value: rows.slice(0, 500).map((r) => r.id) }] });

const addressOf = (url: URL) => `${url.protocol}//${url.host}`;

/** Null for what is not a request: one-time passwords live in the same table. */
function parseRequest(value: string): AppRequest | null {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** What an authorization code stands for. */
async function requestOf(ctx: Ctx, code: string) {
  const row = await ctx.context.internalAdapter.findVerificationValue(code);
  return row && new Date(row.expiresAt) >= new Date() ? parseRequest(row.value) : null;
}

/** The unanswered request behind `code`, if it asks the person who is signed in. */
async function openRequest(ctx: Ctx, code: unknown) {
  const session = await signedIn(ctx);
  const request = typeof code === "string" ? await requestOf(ctx, code) : null;
  const returnsTo = request && URL.canParse(request.redirectURI) ? new URL(request.redirectURI) : null;
  // The page sends the browser to this address, so it must not be one that runs code there.
  const isSafe = returnsTo && !["javascript:", "data:", "vbscript:"].includes(returnsTo.protocol);
  if (!request?.requireConsent || request.userId !== session.user.id || !isSafe) {
    throw new APIError("NOT_FOUND", { message: "This request is no longer open" });
  }
  return { clientId: request.clientId, returnsTo, email: session.user.email };
}

/**
 * An app that connects over MCP gets a person's account only once they allow
 * it on apps/web's /auth/connect (docs/adr/0003). better-auth's mcp() asks
 * only if the app requests it, lets anyone answer, and exchanges a code whose
 * question nobody has answered. The person can also see the apps they allowed
 * and disconnect them, on the web app's Connected apps page.
 */
export const appConsent = () =>
  ({
    id: "app-consent",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/mcp/authorize",
          handler: createAuthMiddleware(async () => ({ context: { query: { prompt: "consent" } } })),
        },
        {
          matcher: (ctx) => ctx.path === "/oauth2/consent",
          handler: createAuthMiddleware(async (ctx) => {
            await openRequest(ctx, ctx.body?.consent_code);
          }),
        },
        {
          matcher: (ctx) => ctx.path === "/mcp/token",
          handler: createAuthMiddleware(async (ctx) => {
            // String(), as mcp() reads it: ["x"] is the code x there.
            const request = ctx.body?.code && (await requestOf(ctx, String(ctx.body.code)));
            if (request && request.requireConsent) {
              throw new APIError("BAD_REQUEST", { error: "invalid_grant", error_description: "The user has not allowed this yet" });
            }
          }),
        },
      ],
      after: [
        {
          // An app can ask for a token at the moment its owner disconnects it. What it asked with is then gone.
          matcher: (ctx) => ctx.path === "/mcp/token",
          handler: createAuthMiddleware(async (ctx) => {
            const { adapter, returned } = ctx.context;
            const accessToken = (returned as { access_token?: string } | undefined)?.access_token;
            if (!accessToken) return;
            const token = await adapter.findOne<AppToken>({ model: TOKENS, where: [{ field: "accessToken", value: accessToken }] });
            if (token) {
              const isRefresh = ctx.body.grant_type === "refresh_token";
              const source = await adapter.findOne(
                isRefresh
                  ? { model: TOKENS, where: [{ field: "refreshToken", value: String(ctx.body.refresh_token) }] }
                  : {
                      model: CONSENTS,
                      where: [
                        { field: "clientId", value: token.clientId },
                        { field: "userId", value: token.userId },
                      ],
                    },
              );
              if (source) {
                // mcp() keeps every token it ever made, so clear those that cannot be renewed.
                const over = isRefresh ? (await tokensFor(ctx, token.userId)).filter((t) => t.refreshTokenExpiresAt < Date.now()) : [];
                if (over.length > 0) await deleteRows(ctx, TOKENS, over);
                return;
              }
              await deleteRows(ctx, TOKENS, [token]);
            }
            throw new APIError("BAD_REQUEST", { error: "invalid_grant", error_description: "The user has disconnected this app" });
          }),
        },
      ],
    },
    endpoints: {
      /** What the consent page shows. */
      getAppRequest: createAuthEndpoint("/mcp/consent", { method: "GET", query: z.object({ code: z.string() }) }, async (ctx) => {
        const { clientId, returnsTo, email } = await openRequest(ctx, ctx.query.code);
        return ctx.json({ app: (await appOf(ctx, clientId)).name, returnsTo: addressOf(returnsTo), email });
      }),
      /** The apps that can use the account of whoever is signed in, the last active one first. */
      listConnectedApps: createAuthEndpoint("/mcp/apps", { method: "GET" }, async (ctx) => {
        const { user } = await signedIn(ctx);
        // When each app last asked for access: it does so when it is connected, and then every hour it is in use.
        const activeAt = new Map<string, number>();
        for (const token of await tokensFor(ctx, user.id)) {
          const endsAt = token.scopes.split(" ").includes("offline_access") ? token.refreshTokenExpiresAt : token.accessTokenExpiresAt;
          if (endsAt > Date.now()) activeAt.set(token.clientId, Math.max(activeAt.get(token.clientId) ?? 0, token.createdAt));
        }
        for (const { clientId } of await unusedCodesFor(ctx, user.id)) activeAt.set(clientId, Date.now());
        const apps = await Promise.all(
          [...activeAt].map(async ([clientId, lastActiveAt]) => {
            const [{ client, name }, [consent]] = await Promise.all([
              appOf(ctx, clientId),
              ctx.context.adapter.findMany<{ createdAt: number }>({
                model: CONSENTS,
                where: [
                  { field: "clientId", value: clientId },
                  { field: "userId", value: user.id },
                ],
                sortBy: { field: "createdAt", direction: "desc" },
                limit: 1,
              }),
            ]);
            const addresses = (client?.redirectUrls ?? "").split(",").filter((url) => URL.canParse(url));
            return {
              clientId,
              name,
              returnsTo: [...new Set(addresses.map((url) => addressOf(new URL(url))))],
              // Apps connected before people were asked have no answer on record.
              connectedAt: consent?.createdAt,
              lastActiveAt,
            };
          }),
        );
        return ctx.json(apps.sort((a, b) => b.lastActiveAt - a.lastActiveAt));
      }),
      /** Ends an app's access at once: the tokens it holds, and a code it has not used yet. */
      disconnectApp: createAuthEndpoint("/mcp/apps/disconnect", { method: "POST", body: z.object({ clientId: z.string() }) }, async (ctx) => {
        const { user } = await signedIn(ctx);
        const { clientId } = ctx.body;
        const ofApp = <T extends { clientId: string }>(rows: T[]) => rows.filter((row) => row.clientId === clientId);
        await deleteRows(ctx, CODES, ofApp(await unusedCodesFor(ctx, user.id)));
        // The yes goes before the tokens, and those until none is left: the hook above refuses one made after that.
        await ctx.context.adapter.deleteMany({
          model: CONSENTS,
          where: [
            { field: "clientId", value: clientId },
            { field: "userId", value: user.id },
          ],
        });
        for (;;) {
          const tokens = ofApp(await tokensFor(ctx, user.id));
          if (tokens.length === 0) break;
          await deleteRows(ctx, TOKENS, tokens);
        }
        return ctx.json({ success: true });
      }),
    },
  }) satisfies BetterAuthPlugin;
