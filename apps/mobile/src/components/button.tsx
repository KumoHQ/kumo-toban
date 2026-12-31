import { ActivityIndicator, Pressable, StyleSheet } from "react-native";

import { Text } from "@/components/text";
import { type Palette, useColors } from "@/lib/colors";

/** A round button. `primary` is the page's one yellow action, `quiet` a pale one, `plain` just its words. */
export function Button({
  title,
  kind = "plain",
  color = "text",
  disabled = false,
  busy = false,
  onPress,
}: {
  title: string;
  kind?: "primary" | "quiet" | "plain";
  color?: keyof Palette;
  disabled?: boolean;
  /** Working on it: a spinner, and no second press. */
  busy?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const off = disabled || busy;
  const textColor = kind === "primary" ? "onSun" : color;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind !== "plain" && [styles.filled, { backgroundColor: kind === "primary" ? colors.sun : colors.sunken }],
        { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 },
      ]}
    >
      {busy && <ActivityIndicator size="small" color={colors[textColor]} />}
      <Text variant={kind === "plain" ? "uiMedium" : "uiStrong"} color={textColor}>
        {title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, paddingHorizontal: 12 },
  filled: { minHeight: 50, paddingHorizontal: 20, borderRadius: 25 },
});
