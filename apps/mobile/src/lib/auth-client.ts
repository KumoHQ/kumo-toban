import { expoClient } from "@better-auth/expo/client";
import { convexClient } from "@convex-dev/better-auth/client/plugins";
import { env } from "@kumo-toban/env/native";
import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Alert } from "react-native";

import { unregisterPush } from "@/lib/push";
import { clearSessionAfterReinstall } from "@/lib/reinstall";

// The variant's scheme (app.config.ts): the origin the backend trusts, and the keychain key prefix.
const scheme = Constants.expoConfig?.scheme as string;

/** The phone's last-used workspace (active-workspace.tsx), kept under the scheme like the session. */
export const workspaceKey = `${scheme}_workspace`;
/** The last Team created in, per workspace (new-issue.tsx): a JSON map of workspace id to Team id. */
export const lastTeamKey = `${scheme}_last_team`;

clearSessionAfterReinstall(scheme);

// Auth goes to <deployment>.convex.site; session cookies live in the keychain.
export const authClient = createAuthClient({
  baseURL: env.EXPO_PUBLIC_CONVEX_SITE_URL,
  plugins: [expoClient({ scheme, storagePrefix: scheme, storage: SecureStore }), convexClient(), emailOTPClient()],
});

/** Signs this phone out; the auth gate then shows sign-in. */
export async function signOut() {
  // This phone stops getting the person's pushes first: the call needs the session.
  const unregistered = await unregisterPush().then(
    () => true,
    () => false,
  );
  const result = unregistered ? await authClient.signOut().catch(() => null) : null;
  if (!result || result.error) {
    Alert.alert("Couldn't sign out", "Check your connection and try again.");
    return;
  }
  // The next person to sign in on this phone starts in their own first workspace.
  SecureStore.setItem(workspaceKey, "");
  SecureStore.setItem(lastTeamKey, "");
}
