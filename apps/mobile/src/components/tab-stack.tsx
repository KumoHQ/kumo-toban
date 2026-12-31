import { type NativeStackNavigationOptions, router, Stack, useNavigation, useRoute, useSegments } from "expo-router";
import { StackActions } from "expo-router/react-navigation";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef } from "react";
import { Platform, Pressable, StyleSheet } from "react-native";

import { Logo } from "@/components/cloud";
import { useHeaderOptions } from "@/components/sky";
import { Text } from "@/components/text";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";

/** The tabs with a TabStack, as the segment under `(tabs)`: quick-create opens its issue in the one it came from. */
export const tabs = ["(inbox)", "my-issues", "projects", "search"];

/**
 * A tab's own stack under the shell header. A workspace switch keeps the tab but
 * returns it to its first screen.
 */
export function TabStack({ title }: { title: string }) {
  const { active } = useActiveWorkspace();
  const navigation = useNavigation();
  const routeKey = useRoute().key;
  const shownId = useRef(active?._id);
  useEffect(() => {
    if (shownId.current === active?._id) return;
    shownId.current = active?._id;
    // Pop this tab's stack by its key. Keying the Stack wouldn't reset it: expo-router keeps the
    // navigation state outside the navigators, so a remounted stack gets its old screens back.
    const stack = navigation.getState()?.routes.find((route) => route.key === routeKey)?.state;
    // Only when it has pushed screens: a preloaded tab that was never opened ignores the action (and warns).
    if (stack?.key && stack.index) navigation.dispatch({ ...StackActions.popToTop(), target: stack.key });
  }, [active?._id, navigation, routeKey]);
  const options = useHeaderOptions();
  return (
    <Stack screenOptions={options}>
      <Stack.Screen
        name="index"
        options={{
          // Android shows it on the page instead (Sky).
          title: Platform.OS === "android" ? "" : title,
          headerLargeTitleEnabled: true,
          headerLeft: () => <WorkspacePill />,
          ...newIssueInHeader(),
        }}
      />
    </Stack>
  );
}

/** The workspace you're in: opens the switcher, where Mute and Sign out are too. */
function WorkspacePill() {
  const colors = useColors();
  const { active } = useActiveWorkspace();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Switch workspace or sign out (${active?.name})`}
      onPress={() => router.push("/workspaces")}
      // iOS puts its own glass behind it.
      style={[styles.pill, Platform.OS === "android" && { backgroundColor: colors.raised, marginLeft: -4 }]}
    >
      <Logo size={26} />
      <Text tight variant="uiStrong" numberOfLines={1} style={styles.name}>
        {active?.name}
      </Text>
      <SymbolView name={{ ios: "chevron.down", android: "expand_more" }} tintColor={colors.text2} size={Platform.OS === "ios" ? 12 : 18} weight="semibold" />
    </Pressable>
  );
}

/** The header's round yellow **+**. A project screen passes its selected Team chip and itself. */
export function NewIssueButton({ teamId, projectId }: { teamId?: string; projectId?: string }) {
  const colors = useColors();
  const tab = useSegments().find((segment) => tabs.includes(segment));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="New issue"
      onPress={() => router.push({ pathname: "/new-issue", params: { tab, teamId, projectId } })}
      style={[styles.plus, { backgroundColor: colors.sun }]}
    >
      <SymbolView name={{ ios: "plus", android: "add" }} tintColor={colors.onSun} size={22} weight="medium" />
    </Pressable>
  );
}

/** The options that put it in the header. On iOS it keeps its own shape instead of the shared glass. */
export function newIssueInHeader(props: { teamId?: string; projectId?: string } = {}): NativeStackNavigationOptions {
  const element = <NewIssueButton {...props} />;
  return Platform.OS === "ios"
    ? { unstable_headerRightItems: () => [{ type: "custom", element, hidesSharedBackground: true }] }
    : { headerRight: () => element };
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 12, borderRadius: 22 },
  name: { maxWidth: 190 },
  plus: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
