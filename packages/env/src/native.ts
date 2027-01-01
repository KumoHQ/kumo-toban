import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

// Every EXPO_PUBLIC_ value is compiled into the app binary, so nothing here is secret.
export const env = createEnv({
  clientPrefix: "EXPO_PUBLIC_",
  client: {
    // The shared app gets both URLs from the server chosen on the phone.
    EXPO_PUBLIC_CONVEX_URL: z.url().optional(),
    EXPO_PUBLIC_CONVEX_SITE_URL: z.url().optional(),
    // Unset means no crash reporting.
    EXPO_PUBLIC_SENTRY_DSN: z.url().optional(),
    // The web app, for "Open on web". Unset means webUrl in apps/mobile/app.settings.json.
    EXPO_PUBLIC_WEB_URL: z.url().optional(),
  },
  // Expo inlines only static `process.env.EXPO_PUBLIC_X` reads, so each is mapped by hand.
  runtimeEnv: {
    EXPO_PUBLIC_CONVEX_URL: process.env.EXPO_PUBLIC_CONVEX_URL,
    EXPO_PUBLIC_CONVEX_SITE_URL: process.env.EXPO_PUBLIC_CONVEX_SITE_URL,
    EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
    EXPO_PUBLIC_WEB_URL: process.env.EXPO_PUBLIC_WEB_URL,
  },
  emptyStringAsUndefined: true,
});
