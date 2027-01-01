import { File, Paths } from "expo-file-system";
import * as SecureStore from "expo-secure-store";

/**
 * Clears a session left in the keychain by an earlier install.
 *
 * The iOS keychain, where expo-secure-store keeps the session, survives uninstalling the app; the
 * documents folder doesn't. So a missing marker file means this is the first launch after an
 * install. Synchronous, so it runs before the auth client reads its cached session.
 */
export function clearSessionAfterReinstall(storagePrefix: string) {
  const marker = new File(Paths.document, "installed");
  if (marker.exists) return;
  SecureStore.setItem(`${storagePrefix}_server`, "");
  clearStoredSession(storagePrefix);
  marker.create();
}

export function clearStoredSession(storagePrefix: string) {
  // The keys @better-auth/expo's expoClient keeps; "{}" is what its own sign-out leaves in them.
  SecureStore.setItem(`${storagePrefix}_cookie`, "{}");
  SecureStore.setItem(`${storagePrefix}_session_data`, "{}");
  // The last-used workspace (auth-client.ts workspaceKey): the first sign-in opens the first one.
  SecureStore.setItem(`${storagePrefix}_workspace`, "");
  // Quick-create's last Team per workspace (auth-client.ts lastTeamKey).
  SecureStore.setItem(`${storagePrefix}_last_team`, "");
  // The last install's push token (push.ts tokenKey): sign-out only unregisters this install's.
  SecureStore.setItem(`${storagePrefix}_push_token`, "");
}
