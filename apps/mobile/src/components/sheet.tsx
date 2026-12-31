import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";

/** The round ✕ that closes a sheet. */
export function CloseButton({ onPress = () => router.back(), disabled }: { onPress?: () => void; disabled?: boolean }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={disabled} onPress={onPress} style={styles.close}>
      <SymbolView name={{ ios: "xmark", android: "close" }} size={17} weight="medium" tintColor={colors.text2} />
    </Pressable>
  );
}

/** A sheet's top line: its title, or `children` in its place, and the ✕. */
export function SheetHeader({ title, onClose, children }: { title?: string; onClose?: () => void; children?: ReactNode }) {
  return (
    <View style={styles.header}>
      {title ? (
        <Text accessibilityRole="header" variant="section" style={styles.title}>
          {title}
        </Text>
      ) : (
        children
      )}
      <CloseButton onPress={onClose} />
    </View>
  );
}

/**
 * What stands above the list in a sheet of a fixed height. The list must come right after it:
 * react-native-screens sizes the list to what this one native view leaves over.
 */
export function SheetTop({ children }: { children: ReactNode }) {
  return (
    <View collapsable={false} style={styles.top}>
      {children}
    </View>
  );
}

/** What's in a sheet as tall as its content: it scrolls once that is more than the phone has room for. */
export function SheetBody({ children }: { children: ReactNode }) {
  const { height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  return (
    <ScrollView style={{ maxHeight: height * 0.85 }} contentContainerStyle={[styles.body, { paddingBottom: bottom + 8 }]}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // The ✕ reaches 44, so it sits closer to the edge than the title does.
  header: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingLeft: 20, paddingRight: 8 },
  title: { flex: 1 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  top: { paddingTop: 18 },
  body: { paddingTop: 18 },
});
