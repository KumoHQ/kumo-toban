"use client";

import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { env } from "@kumo-toban/env/web";
import { ConvexReactClient } from "convex/react";

import { authClient } from "@/lib/auth-client";

import { KeyboardNavigationProvider } from "@/components/keyboard-navigation-context";
import { ThemeProvider } from "@/components/theme-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";

const convex = new ConvexReactClient(
  env.NEXT_PUBLIC_CONVEX_SAME_ORIGIN && typeof window !== "undefined" ? window.location.origin : env.NEXT_PUBLIC_CONVEX_URL,
);

export default function Providers({
  children,
  initialToken,
}: {
  children: React.ReactNode;
  initialToken?: string | null;
}) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {/* The provider's AuthClient type does not accept the client createAuthClient
          actually returns — a typing quirk in @convex-dev/better-auth's react
          entry, not a shape mismatch. Cast confined here so consumers keep the
          fully-typed plugin methods (authClient.emailOtp.*). */}
      <ConvexBetterAuthProvider
        client={convex}
        authClient={authClient as unknown as React.ComponentProps<typeof ConvexBetterAuthProvider>["authClient"]}
        initialToken={initialToken}
      >
        {/* Above the workspace: an order can run through issues of several. */}
        <KeyboardNavigationProvider>
          <TooltipProvider>
            {children}
          </TooltipProvider>
        </KeyboardNavigationProvider>
      </ConvexBetterAuthProvider>
      {/* Clear of the issue panel's buttons: they are bottom right, and along the bottom on a phone. */}
      <Toaster richColors position="bottom-center" mobileOffset={{ bottom: 72 }} />
    </ThemeProvider>
  );
}
