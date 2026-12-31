import { getAuthConfigProvider } from "@convex-dev/better-auth/auth-config";
import type { AuthConfig } from "convex/server";

// Replaces packages/backend/convex/auth.config.ts in the Docker setup. Convex
// gets the sign-in keys from itself: inside its container the public address
// leads nowhere when it is localhost.
export default {
  providers: [{ ...getAuthConfigProvider(), jwks: "http://localhost:3211/api/auth/convex/jwks" }],
} as AuthConfig;
