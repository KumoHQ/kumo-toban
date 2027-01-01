import { env } from "@kumo-toban/env/native";
import { ConvexReactClient } from "convex/react";

import { configureCrashReporting } from "./crash";
import { canChooseServer, requireServer } from "./server";

if (!canChooseServer) configureCrashReporting(env.EXPO_PUBLIC_SENTRY_DSN);

let client: ConvexReactClient | undefined;

/** The provider and push share one client, created only after server selection. */
export function getConvex() {
  return (client ??= new ConvexReactClient(requireServer().convexUrl, {
    expectAuth: true,
    unsavedChangesWarning: false,
  }));
}
