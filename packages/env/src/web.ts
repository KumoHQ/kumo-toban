import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const env = createEnv({
  client: {
    NEXT_PUBLIC_CONVEX_URL: z.url(),
    NEXT_PUBLIC_CONVEX_SITE_URL: z.url(),
    // Docker: only the server reaches Convex at the addresses above, and browsers find it at the app's own.
    NEXT_PUBLIC_CONVEX_SAME_ORIGIN: z.literal("1").optional(),
  },
  runtimeEnv: {
    NEXT_PUBLIC_CONVEX_URL: process.env.NEXT_PUBLIC_CONVEX_URL,
    NEXT_PUBLIC_CONVEX_SITE_URL: process.env.NEXT_PUBLIC_CONVEX_SITE_URL,
    NEXT_PUBLIC_CONVEX_SAME_ORIGIN: process.env.NEXT_PUBLIC_CONVEX_SAME_ORIGIN,
  },
  emptyStringAsUndefined: true,
});
