import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect, useRef } from "react";

import { useActiveWorkspace } from "@/lib/active-workspace";
import { reportError } from "@/lib/crash";
import { registerForPush } from "@/lib/push";

/**
 * Push on this phone while signed in: registers it, keeps the icon badge, and
 * opens tapped pushes. Mounted with the tabs, so a tap waits until there's an Inbox to open it in.
 */
export function usePush() {
  useEffect(() => {
    const register = (devicePushToken?: Notifications.DevicePushToken) =>
      registerForPush(devicePushToken).catch(reportError);
    void register();
    // The push service can change the token while the app runs.
    const subscription = Notifications.addPushTokenListener((devicePushToken) => void register(devicePushToken));
    return () => subscription.remove();
  }, []);

  // While the app is open; each push carries the count otherwise.
  const total = useQuery(api.notifications.getUnreadCounts)?.total;
  useEffect(() => {
    // Only the icon's number: nothing to tell the person if it fails.
    if (total !== undefined) Notifications.setBadgeCountAsync(total).catch(() => false);
  }, [total]);

  useOpenTappedPush();
}

/**
 * A tapped push, from a cold start or while running, opens its issue in the Inbox tab, at the
 * comment for comment pushes. Another workspace's push switches to it first.
 */
function useOpenTappedPush() {
  const response = Notifications.useLastNotificationResponse();
  const { workspaces, active, select } = useActiveWorkspace();
  const opened = useRef<string>(undefined);
  useEffect(() => {
    if (!response || !active) return;
    const tap = response.notification.request;
    const { issueId, workspaceId, url, commentId } = tap.content.data ?? {};
    if (opened.current === tap.identifier || typeof issueId !== "string") return;
    const workspace = workspaces?.find((w) => w._id === workspaceId);
    // A switch returns every tab to its first screen, so the issue opens once it has landed.
    if (workspace && workspace._id !== active._id) return select(workspace._id);
    opened.current = tap.identifier;
    Notifications.clearLastNotificationResponse();
    const identifier = typeof url === "string" ? url.split("/").pop() : undefined;
    router.push({
      pathname: "/issue/[id]",
      params: { id: issueId, ...(identifier && { identifier }), ...(typeof commentId === "string" && { commentId }) },
    });
  }, [response, workspaces, active, select]);
}
