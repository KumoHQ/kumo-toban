import { env } from "@kumo-toban/env/native";
import { ConvexReactClient } from "convex/react";

import { configureCrashReporting } from "./crash";

// Before the client is made and any provider mounts. Here, not in app/_layout.tsx, because
// the root's imports (the auth gate, push) load this module before the layout's own code runs.
configureCrashReporting(env.EXPO_PUBLIC_SENTRY_DSN);

/** The app's one Convex client: the root provider's, and push registration's outside React (lib/push.ts). */
export const convex = new ConvexReactClient(env.EXPO_PUBLIC_CONVEX_URL, {
  // Queries wait for the session's Convex token instead of running signed out first.
  expectAuth: true,
  unsavedChangesWarning: false,
});
