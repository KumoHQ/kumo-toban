import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { usePathname, useSegments } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useState } from "react";
import { Platform } from "react-native";

import { fonts } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";

/** The system tab bar: Liquid Glass on iOS, Material 3 on Android. An open issue has its own bar in its place. */
export function AppTabs() {
  const colors = useColors();
  const { active } = useActiveWorkspace();
  const [onIssue, setOnIssue] = useState(false);
  const atIssue = /\/issue\/[^/]+$/.test(usePathname());
  // A sheet over the tabs has its own path; the page under it stays as it was.
  if (useSegments()[0] === "(tabs)" && atIssue !== onIssue) setOnIssue(atIssue);
  const unread = useQuery(api.notifications.getUnreadCounts);
  const muted = useQuery(api.workspaces.listMuted);
  // The active workspace's unread count, under the switcher's rules: a muted workspace counts nothing.
  const count = !active || !muted || muted.includes(active._id) ? 0 : (unread?.byWorkspace[active._id] ?? 0);
  return (
    <NativeTabs
      hidden={onIssue}
      // Hidden, Android's bar still fills the strip behind the gesture line, under the issue's own bar.
      backgroundColor={onIssue && Platform.OS === "android" ? colors.surface : colors.chrome}
      iconColor={{ default: colors.text2, selected: colors.text }}
      labelStyle={{
        default: { fontFamily: fonts.medium, color: colors.text2 },
        selected: { fontFamily: fonts.medium, color: colors.text },
      }}
      indicatorColor={colors.line}
      labelVisibilityMode="labeled"
      badgeBackgroundColor={colors.sky}
      badgeTextColor={colors.onSky}
    >
      <NativeTabs.Trigger name="(inbox)">
        <NativeTabs.Trigger.Icon sf={{ default: "tray", selected: "tray.fill" }} md="inbox" />
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        {count > 0 && <NativeTabs.Trigger.Badge>{String(count)}</NativeTabs.Trigger.Badge>}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="my-issues">
        <NativeTabs.Trigger.Icon sf={{ default: "person.crop.circle", selected: "person.crop.circle.fill" }} md="account_circle" />
        <NativeTabs.Trigger.Label>My issues</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="projects">
        <NativeTabs.Trigger.Icon sf={{ default: "square.stack.3d.up", selected: "square.stack.3d.up.fill" }} md="stacks" />
        <NativeTabs.Trigger.Label>Projects</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      {/* The round search button on iOS; a fourth tab on Android. */}
      <NativeTabs.Trigger name="search" role="search">
        <NativeTabs.Trigger.Icon md="search" />
        <NativeTabs.Trigger.Label>Search</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
