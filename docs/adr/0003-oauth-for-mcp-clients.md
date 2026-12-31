# MCP clients may authenticate by OAuth, and a Grant carries full authority

claude.ai's custom connectors offer only a URL — no header — and refuse to
connect without OAuth Dynamic Client Registration, so an API key cannot reach
them. better-auth's `oidcProvider` and `mcp` plugins are enabled to serve
`/oauth2/{register,authorize,token,consent}` plus the protected-resource
metadata the MCP spec requires. A token issued this way carries `["*"]` scopes
and no bound workspace: it is exactly what the person who approved it can do.

## Considered options

**Scopes negotiated through OAuth.** The right answer, and deferred. It needs a
consent screen that explains and records a chosen subset, and the value of
shipping is higher than the value of that UI for now.

**A key in the URL query string.** Built, then reverted. claude.ai never issues
a request a query parameter could authenticate — it stops at registration — so
it delivered nothing while adding an authentication path nothing exercised.

**Convex as the OAuth issuer.** Rejected for the authorize step, which is
user-facing: a `convex.site` host asking for credentials is indistinguishable
from phishing. The issuer is the address people open Kumo at, accepting that it
depends on the web app being up.

**A synthetic API key per session.** Rejected: it writes rows into `apiKeys`
that no administrator created and no one can meaningfully revoke.

## Consequences

**A Grant is unlimited.** Approving a connector gives it every workspace the
approver can reach, including issue deletion. The consent screen
is the only place this is disclosed, so it is never skipped. better-auth's `mcp`
plugin skips it unless the client itself sends `prompt=consent`, and exchanges a
code whose question nobody has answered; `lib/appConsent.ts` closes both. The
screen is `/auth/connect` in the web app, which the authorize step already
depends on for signing in.

**Registration is open.** Dynamic Client Registration is what claude.ai
requires, so any party who knows the URL can register a client and send someone
an authorize link. The consent screen naming the client is the only guard.

**A person ends their own Grants.** They do not appear alongside API keys,
because they are not keys: Settings, Connected apps lists the apps that hold one
for whoever is signed in, and disconnecting deletes that app's tokens,
unused codes and consent, so it stops at once. An app that asks for a token at the same moment is
refused (`lib/appConsent.ts`). A Grant nobody uses ends when its refresh token
expires after seven days. Administrators cannot see or end the Grants of others;
removing someone from a workspace ends what their apps can do there.

`ApiAuth` now carries `userId`, with `apiKeyId` optional. Workspace access
already resolved through the key's creator, so both authentication paths now
answer the same question directly. `lastUsedAt` is only written for API keys,
so Grants leave no trace in that column. Connected apps goes by when an
app last asked for a token instead, which an app in use does every hour.
