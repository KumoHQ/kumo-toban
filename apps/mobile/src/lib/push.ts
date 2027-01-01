import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { CHANNELS } from "@kumo-toban/backend/convex/lib/pushMessage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import settings from "../../app.settings.json";
import { getConvex } from "@/lib/convex";
import { reportError } from "@/lib/crash";
import { issueOnScreen } from "@/lib/issue-on-screen";

/** Android channels, one per kind that pushes, with the ids the backend sends. */
export const channels = [
  [CHANNELS.assigned, "Assignments"],
  [CHANNELS.mentioned, "Mentions"],
  [CHANNELS.commented, "Comments"],
  [CHANNELS.subscribed, "Status changes"],
] as const;

/** Offline, a Convex call waits for the connection instead of failing: sign-out gives up after this. */
const UNREGISTER_TIMEOUT_MS = 5_000;

/** The token this phone registered, for sign-out; kept under the scheme like the session (reinstall.ts clears it). */
const tokenKey = `${Constants.expoConfig?.scheme as string}_push_token`;

/** Sign-outs started so far, and whether one is under way. */
let signOuts = 0;
let signingOut = false;

/** In the foreground a push shows as usual, unless its issue is on screen and updates live. */
export function foregroundBehavior(notification: Notifications.Notification): Notifications.NotificationBehavior {
  const onScreen = issueOnScreen();
  const show = !onScreen || notification.request.content.data?.issueId !== onScreen;
  return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const behavior = foregroundBehavior(notification);
    // Its issue is on screen, so it's been seen: read, as opening the issue makes it.
    if (!behavior.shouldShowList) {
      const issueId = notification.request.content.data?.issueId as Id<"issues">;
      getConvex().mutation(api.notifications.markReadForIssue, { issueId }).catch(reportError);
    }
    return behavior;
  },
});

/**
 * Registers this phone's Expo push token for the signed-in person. Android 13+ asks for
 * permission only once a channel exists, so the channels come first. Permission is asked while the
 * system still lets the app ask: Android 13+ reports "denied" before the first ask, and stops asking
 * itself after a second "no"; iOS asks once. `devicePushToken` is the one `addPushTokenListener` hands over.
 * Does nothing while signing out.
 */
export async function registerForPush(devicePushToken?: Notifications.DevicePushToken) {
  if (signingOut || !settings.webUrl || !Constants.expoConfig?.extra?.eas?.projectId) return;
  const signOutsBefore = signOuts;
  if (Platform.OS === "android") {
    for (const [id, name] of channels) {
      await Notifications.setNotificationChannelAsync(id, { name, importance: AndroidImportance.HIGH });
    }
  }
  let { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status !== Notifications.PermissionStatus.GRANTED && canAskAgain) ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== Notifications.PermissionStatus.GRANTED) return;
  const { data: token } = await Notifications.getExpoPushTokenAsync({
    projectId: Constants.expoConfig?.extra?.eas?.projectId,
    // Fetching the device token again would fire the token listener again (on iOS, every time).
    devicePushToken,
  });
  // Sign-out started while the token was fetched: nothing for the person leaving.
  if (signOuts !== signOutsBefore) return;
  // Saved before the server hears of it, with no await in between, so any sign-out from here knows
  // what to remove. Convex runs a client's mutations in order, so its unregister lands after this.
  SecureStore.setItem(tokenKey, token);
  await getConvex().mutation(api.push.registerToken, { token, platform: Platform.OS === "ios" ? "ios" : "android" });
}

/**
 * Sign-out, while the session still lasts (the call needs it): this phone stops getting the
 * person's pushes, and loses their badge. Throws when the server couldn't be told within 5 s.
 */
export async function unregisterPush() {
  signingOut = true;
  signOuts++;
  try {
    const token = SecureStore.getItem(tokenKey);
    if (token) await withTimeout(getConvex().mutation(api.push.unregisterToken, { token }), UNREGISTER_TIMEOUT_MS);
    SecureStore.setItem(tokenKey, "");
  } finally {
    signingOut = false;
  }
  // Only the icon's number: nothing to tell the person if it fails.
  await Notifications.setBadgeCountAsync(0).catch(() => false);
}

function withTimeout<T>(promise: Promise<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer in ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
