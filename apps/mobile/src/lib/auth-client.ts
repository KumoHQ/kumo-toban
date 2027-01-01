import { expoClient } from "@better-auth/expo/client";
import { convexClient } from "@convex-dev/better-auth/client/plugins";
import { emailOTPClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { Alert } from "react-native";

import { unregisterPush } from "@/lib/push";
import { canChooseServer, requireServer, scheme } from "@/lib/server";

function createClient() {
  const { authUrl, storagePrefix } = requireServer();
  return createAuthClient({
    baseURL: authUrl,
    // Older servers have only the web route. Never fall back to it for the shared app.
    basePath: canChooseServer ? "/api/auth/phone" : "/api/auth",
    plugins: [expoClient({ scheme, storagePrefix, storage: SecureStore }), convexClient(), emailOTPClient()],
  });
}

let client: ReturnType<typeof createClient> | undefined;
export function getAuthClient() {
  return (client ??= createClient());
}

export function sessionKeys() {
  const { storagePrefix } = requireServer();
  return { workspaceKey: `${storagePrefix}_workspace`, lastTeamKey: `${storagePrefix}_last_team` };
}

/** Signs this phone out; the auth gate then shows sign-in. */
export async function signOut() {
  // This phone stops getting the person's pushes first: the call needs the session.
  const unregistered = await unregisterPush().then(
    () => true,
    () => false,
  );
  const result = unregistered ? await getAuthClient().signOut().catch(() => null) : null;
  if (!result || result.error) {
    Alert.alert("Couldn't sign out", "Check your connection and try again.");
    return;
  }
  // The next person to sign in on this phone starts in their own first workspace.
  const { workspaceKey, lastTeamKey } = sessionKeys();
  SecureStore.setItem(workspaceKey, "");
  SecureStore.setItem(lastTeamKey, "");
}
