import { env } from "@kumo-toban/env/native";
import { reloadAppAsync, uuid } from "expo";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Alert } from "react-native";

import settings from "../../app.settings.json";
import { clearSessionAfterReinstall, clearStoredSession } from "./reinstall";
import { serverOrigin } from "./server-address";

export const scheme = Constants.expoConfig?.scheme as string;
export const canChooseServer = !settings.webUrl;
const serverKey = `${scheme}_server`;

type Server = { webUrl: string; convexUrl: string; authUrl: string; storagePrefix: string };

function readServer(): Server | null {
  clearSessionAfterReinstall(scheme);
  if (!canChooseServer) {
    const { EXPO_PUBLIC_CONVEX_URL: convexUrl, EXPO_PUBLIC_CONVEX_SITE_URL: authUrl } = env;
    if (!convexUrl || !authUrl) throw new Error("Set both Convex URLs for a single-server build.");
    return { webUrl: env.EXPO_PUBLIC_WEB_URL ?? settings.webUrl, convexUrl, authUrl, storagePrefix: scheme };
  }
  const saved = SecureStore.getItem(serverKey);
  if (!saved) return null;
  try {
    const { origin, id } = JSON.parse(saved);
    if (typeof origin !== "string" || serverOrigin(origin) !== origin || !/^[a-f0-9-]{36}$/i.test(id)) return null;
    return { webUrl: origin, authUrl: origin, convexUrl: origin, storagePrefix: `${scheme}_${id}` };
  } catch {
    return null;
  }
}

// One connection per JS runtime. The router can ask about a link before the root mounts.
let current: Server | null | undefined;
export function getServer() {
  if (current === undefined) current = readServer();
  return current;
}

export function requireServer() {
  const server = getServer();
  if (!server) throw new Error("Choose a server before signing in.");
  return server;
}

export function connectServer(origin: string) {
  if (!canChooseServer || getServer() || serverOrigin(origin) !== origin) throw new Error("Invalid server.");
  // New namespace even when returning to the same address. A late auth response from
  // a disconnected server can never become the next server's session.
  const id = uuid.v4();
  SecureStore.setItem(serverKey, JSON.stringify({ origin, id }));
  current = { webUrl: origin, authUrl: origin, convexUrl: origin, storagePrefix: `${scheme}_${id}` };
  return current;
}

/** Works offline too. Drop the local session and restart with no cached queries or navigation. */
export async function forgetServer() {
  const server = getServer();
  if (!canChooseServer || !server) return;
  try {
    SecureStore.setItem(serverKey, "");
    clearStoredSession(server.storagePrefix);
    await reloadAppAsync("Change server");
  } catch {
    Alert.alert("Couldn’t restart Kumo Toban", "Close the app and reopen it to change servers.");
  }
}

export function confirmForgetServer() {
  Alert.alert("Disconnect from this server?", "This removes your sign-in from this phone. Unsynced changes will be lost. Your account stays on the server.", [
    { text: "Cancel", style: "cancel" },
    { text: "Disconnect", style: "destructive", onPress: forgetServer },
  ]);
}
