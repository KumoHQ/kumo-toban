import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Image, Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/button";
import { ServerControls } from "@/components/server-controls";
import { SheetBody, SheetHeader } from "@/components/sheet";
import { Text } from "@/components/text";
import { VersionLabel } from "@/components/version-label";
import { type PhoneWorkspace, useActiveWorkspace } from "@/lib/active-workspace";
import { signOut } from "@/lib/auth-client";
import { useColors } from "@/lib/colors";
import { alertError } from "@/lib/errors";

/** You, and the workspace switcher: unread counts, a bell each that mutes it, and Sign out. */
export default function WorkspacesScreen() {
  const colors = useColors();
  const { workspaces, active, select } = useActiveWorkspace();
  const unread = useQuery(api.notifications.getUnreadCounts);
  const muted = useQuery(api.workspaces.listMuted);
  const user = useQuery(api.auth.getCurrentUser);
  const setMuted = useMutation(api.workspaces.setMuted).withOptimisticUpdate((store, { workspaceId, muted: mute }) => {
    const current = store.getQuery(api.workspaces.listMuted, {});
    if (current) {
      const others = current.filter((id) => id !== workspaceId);
      store.setQuery(api.workspaces.listMuted, {}, mute ? [...others, workspaceId] : others);
    }
  });

  async function toggleMute(workspace: PhoneWorkspace, mute: boolean) {
    try {
      await setMuted({ workspaceId: workspace._id, muted: mute });
    } catch (error) {
      alertError(`Couldn't ${mute ? "mute" : "unmute"} ${workspace.name}`, error);
    }
  }

  return (
    <SheetBody>
      <SheetHeader>
        {user && <Avatar person={user} size={36} solid />}
        <View accessible style={styles.text}>
          <Text variant="rowStrong" numberOfLines={1}>
            {user?.name}
          </Text>
          <Text variant="small" color="text2" numberOfLines={1}>
            {user?.email}
          </Text>
        </View>
      </SheetHeader>
      <Text accessibilityRole="header" variant="smallMedium" color="text2" style={styles.heading}>
        Workspaces
      </Text>
      {workspaces?.map((workspace) => {
        const isMuted = muted?.includes(workspace._id) ?? false;
        // The badge rules: a muted workspace counts nothing.
        const count = isMuted ? 0 : (unread?.byWorkspace[workspace._id] ?? 0);
        const isActive = workspace._id === active?._id;
        const detail = isMuted ? "Muted" : count ? `${count} unread` : undefined;
        return (
          <View key={workspace._id} style={[styles.row, isActive && { backgroundColor: colors.selected }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={detail ? `${workspace.name}, ${detail}` : workspace.name}
              onPress={() => {
                select(workspace._id);
                router.back();
              }}
              style={styles.open}
            >
              {workspace.logoUrl ? (
                <Image source={{ uri: workspace.logoUrl }} style={styles.logo} />
              ) : (
                <View style={[styles.logo, { backgroundColor: isActive ? colors.text : colors.text2 }]}>
                  <Text variant="rowStrong" color="surface">
                    {workspace.name[0]?.toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={styles.text}>
                <Text variant="rowStrong" numberOfLines={1}>
                  {workspace.name}
                </Text>
                {detail && (
                  <Text variant="small" color="text2">
                    {detail}
                  </Text>
                )}
              </View>
              {isActive && <SymbolView name={{ ios: "checkmark", android: "check" }} tintColor={colors.text} size={18} weight="medium" />}
            </Pressable>
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={`Mute ${workspace.name}`}
              accessibilityState={{ checked: isMuted }}
              onPress={() => toggleMute(workspace, !isMuted)}
              style={styles.bell}
            >
              <SymbolView
                name={isMuted ? { ios: "bell.slash", android: "notifications_off" } : { ios: "bell", android: "notifications" }}
                tintColor={colors.text2}
                size={20}
              />
            </Pressable>
          </View>
        );
      })}
      <View style={styles.footer}>
        <Button kind="quiet" color="red" title="Sign out" onPress={signOut} />
        <ServerControls />
        <View style={styles.version}>
          <VersionLabel />
        </View>
      </View>
    </SheetBody>
  );
}

const styles = StyleSheet.create({
  heading: { paddingTop: 14, paddingBottom: 6, paddingHorizontal: 20 },
  row: { flexDirection: "row", alignItems: "center", marginHorizontal: 8, borderRadius: 14 },
  open: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingLeft: 12, paddingVertical: 10 },
  logo: { width: 38, height: 38, borderRadius: 10, borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
  bell: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  footer: { gap: 12, paddingTop: 20, paddingHorizontal: 16 },
  version: { alignItems: "center" },
});
