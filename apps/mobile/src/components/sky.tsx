import type { NativeStackNavigationOptions } from "expo-router";
import type { ReactNode } from "react";
import { Platform, StyleSheet, View } from "react-native";

import { Cloud } from "@/components/cloud";
import { fonts, Text } from "@/components/text";
import { useColors } from "@/lib/colors";

/** Every screen's header: part of the sky, without a line under it. */
export function useHeaderOptions(): NativeStackNavigationOptions {
  const colors = useColors();
  return {
    headerTintColor: colors.text,
    headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 17 },
    headerLargeTitleStyle: { fontFamily: fonts.semibold, fontSize: 30 },
    headerShadowVisible: false,
    headerBackButtonDisplayMode: "minimal",
    contentStyle: { backgroundColor: colors.surface },
    // iOS lets the page show through; Android's bar is opaque.
    ...(Platform.OS === "android" && { headerStyle: { backgroundColor: colors.chrome } }),
  };
}

/**
 * The pale top of a page, down to the round corners of the white sheet its work sits on. It goes
 * first in the page's scroll view, whose own background is the sheet's. `title` is the page's large
 * title: iOS has it in its header, Android's header has no room for one.
 */
export function Sky({ title, children }: { title?: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ backgroundColor: colors.chrome }}>
      {/* More sky above, behind the header and when the page is pulled down. */}
      <View style={[styles.above, { backgroundColor: colors.chrome }]} />
      <View style={styles.content}>
        {Platform.OS === "android" && title && (
          <Text accessibilityRole="header" variant="largeTitle" style={styles.title}>
            {title}
          </Text>
        )}
        {children}
      </View>
      <View style={[styles.corners, { backgroundColor: colors.surface }]} />
    </View>
  );
}

/** Two clouds and a line or two, for a page with nothing on it. */
export function EmptyState({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.empty}>
      <View aria-hidden style={styles.clouds}>
        <View style={styles.behind}>
          <Cloud width={92} color={colors.hover} />
        </View>
        <Cloud width={118} color={colors.line} />
      </View>
      <Text accessibilityLiveRegion="polite" variant="section" style={styles.centred}>
        {title}
      </Text>
      {text && (
        <Text color="text2" style={styles.centred}>
          {text}
        </Text>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  above: { position: "absolute", left: 0, right: 0, top: -1000, height: 1000 },
  content: { paddingHorizontal: 16, paddingBottom: 14, gap: 14 },
  title: { paddingHorizontal: 4 },
  corners: { height: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderCurve: "continuous" },
  empty: { alignItems: "center", gap: 6, paddingTop: 72, paddingBottom: 48, paddingHorizontal: 56 },
  clouds: { width: 158, height: 92, justifyContent: "flex-end", marginBottom: 14 },
  behind: { position: "absolute", top: 0, right: 0 },
  centred: { textAlign: "center" },
});
