import { Pressable, StyleSheet } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";

import { Avatar } from "@/components/avatar";
import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";
import { hideToast, useToast } from "@/lib/toast";

/** "Noor Haddad has it now", with Undo: above the issue's bottom bar for a few seconds. */
export function Toast({ issueId }: { issueId: string }) {
  const colors = useColors();
  const toast = useToast(issueId);
  if (!toast) return null;
  return (
    <Animated.View
      key={toast.text}
      entering={FadeInDown.duration(220)}
      exiting={FadeOut.duration(150)}
      style={[styles.toast, { backgroundColor: colors.toast }]}
    >
      {toast.person && <Avatar person={toast.person} size={26} hasIt />}
      <Text variant="uiMedium" color="onToast" numberOfLines={1} style={styles.text}>
        {toast.text}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Undo"
        onPress={() => {
          toast.undo();
          hideToast();
        }}
        style={styles.undo}
      >
        <Text variant="uiStrong" color="toastAction">
          Undo
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingLeft: 14, borderRadius: 16, borderCurve: "continuous" },
  text: { flex: 1 },
  undo: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16 },
});
