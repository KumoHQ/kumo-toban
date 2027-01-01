import { expo } from "@better-auth/expo";
import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { Resend } from "@convex-dev/resend";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { emailOTP } from "better-auth/plugins/email-otp";
import { mcp } from "better-auth/plugins";

import type { DataModel } from "./_generated/dataModel";

import { components, internal } from "./_generated/api";
import { type ActionCtx, query } from "./_generated/server";
import authConfig from "./auth.config";
import { appConsent } from "./lib/appConsent";
import { resolveAvatarUrl } from "./lib/auth";
import { type Email, emailFrom, signInCodeEmail } from "./lib/emailHtml";

const siteUrl = process.env.SITE_URL!;

export const authComponent = createClient<DataModel>(components.betterAuth);
export const resend = new Resend(components.resend, { testMode: false });

/**
 * The mobile app's scheme origins this deployment trusts, comma-separated in
 * APP_TRUSTED_ORIGINS: `scheme` in apps/mobile/app.settings.json, as
 * "kumotoban://", and "kumotoban-dev://" for its development build.
 * Expo Go's exp: is dropped even if listed: better-auth prefix-matches
 * schemes, so it would trust any Expo Go URL.
 * (expo() adds exp:// itself only under NODE_ENV=development; never set it on
 * a deployment.)
 */
// Typed by hand: apps/mobile type-checks this file too, where `process` can be `any`.
export function appTrustedOrigins(value: string | undefined = process.env.APP_TRUSTED_ORIGINS) {
  return (value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin && !origin.startsWith("exp:"));
}

function createAuth(ctx: GenericCtx<DataModel>, phone = false) {
  // Codes are only asked for over HTTP, where ctx is an action's.
  const options = authOptions(
    authComponent.adapter(ctx),
    (mail) => (ctx as ActionCtx).runAction(internal.smtp.send, mail),
    phone,
  );
  return betterAuth(options);
}

// Everything but the database, so auth.test.ts can run it on an in-memory adapter.
export function authOptions(
  database: BetterAuthOptions["database"],
  sendBySmtp?: (mail: Email & { to: string }) => Promise<unknown>,
  phone = false,
) {
  // The store app never uses the web route that registers first-time users.
  const basePath = phone ? "/api/auth/phone" : "/api/auth";
  return {
    baseURL: siteUrl,
    basePath,
    trustedOrigins: [siteUrl, ...appTrustedOrigins()],
    database,
    // expo() also serves this for social sign-in: it redirects to any https
    // URL, an open redirect. The app signs in by email OTP only.
    disabledPaths: ["/expo-authorization-proxy"],
    emailAndPassword: {
      enabled: !phone,
    },
    plugins: [
      // The Expo app's fetch sends no Origin header: this copies its
      // expo-origin header (the app's scheme) into Origin, so the origin check
      // can match it against trustedOrigins. First, as in the Convex Expo guide.
      expo(),
      // Keep the real OTP attempt limit. Only the public response is uniform, so a
      // missing, expired or exhausted code cannot disclose whether the user exists.
      {
        id: "phone-otp-errors",
        async onResponse(response: Response) {
          if (!phone || (response.status !== 400 && response.status !== 403)) return;
          const problem = await response.clone().json().catch(() => null) as { code?: string } | null;
          if (!["INVALID_OTP", "OTP_EXPIRED", "TOO_MANY_ATTEMPTS"].includes(problem?.code ?? "")) return;
          return {
            response: Response.json({ code: "INVALID_OTP", message: "Invalid code" }, { status: 400 }),
          };
        },
      },
      // Lets MCP clients that cannot send an Authorization header — notably
      // claude.ai's connectors — authenticate by OAuth instead. Wires the OIDC
      // provider and both discovery documents. See docs/adr/0003.
      mcp({
        loginPage: "/auth/sign-in",
        // The protected resource is the MCP endpoint itself, which Convex
        // serves — not the app origin. A client that connects to convex.site
        // and reads a resource of the app's address would reject the mismatch.
        resource: `${process.env.CONVEX_SITE_URL}/mcp`,
        oidcConfig: {
          loginPage: "/auth/sign-in",
          // claude.ai registers itself on first connect; there is no way to
          // pre-approve a client it has not created yet.
          allowDynamicClientRegistration: true,
          requirePKCE: true,
          // The issuer must match the host serving the metadata. baseURL is the
          // branded domain because the authorize step is user-facing, and a
          // convex.site host asking for credentials reads as phishing.
          metadata: { issuer: siteUrl },
          // A Grant carries everything its approver can do (docs/adr/0003), and
          // this page is the only place that says so. appConsent() makes sure
          // it is never skipped.
          consentPage: "/auth/connect",
        },
      }),
      appConsent(),
      emailOTP({
        disableSignUp: phone,
        sendVerificationOTP: async ({ email, otp }) => {
          const mail = { to: email, ...signInCodeEmail(otp) };
          if (process.env.SMTP_URL && sendBySmtp) {
            await sendBySmtp(mail);
            return;
          }
          // The Convex Resend component requires a mutation context,
          // but better-auth callbacks run outside of it. Use fetch directly.
          const apiKey = process.env.RESEND_API_KEY;
          if (!apiKey) {
            console.error("Neither SMTP_URL nor RESEND_API_KEY is set");
            throw new Error("Email service not configured");
          }
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ from: emailFrom(), ...mail }),
          });
          if (!res.ok) {
            const body = await res.text();
            console.error("Resend API error:", res.status, body);
            throw new Error("Failed to send verification email");
          }
        },
      }),
      convex({
        authConfig,
        options: { basePath },
        jwksRotateOnTokenGenerationError: true,
      }),
    ],
  } satisfies BetterAuthOptions;
}

export { createAuth };

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity || !identity.email) {
      return null;
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", identity.email!))
      .unique();

    if (!user) return null;

    const avatarUrl = await resolveAvatarUrl(ctx, user);

    return { ...user, avatarUrl };
  },
});
