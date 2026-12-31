import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";

/** A segmented switch: the Inbox's All / Unread, the issue's Comments / History. On the sky it is white; on a sheet, sunken. */
export function Segmented<T extends string | boolean>({
  options,
  value,
  onChange,
  on = "sky",
}: {
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
  on?: "sky" | "sheet";
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" style={[styles.track, { backgroundColor: on === "sky" ? colors.sunken : colors.hover }]}>
      {options.map(([option, label]) => {
        const selected = value === option;
        return (
          <Pressable
            key={label}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onChange(option)}
            style={[styles.segment, selected && [styles.thumb, { backgroundColor: colors.thumb }]]}
          >
            <Text tight variant={selected ? "uiStrong" : "uiMedium"} color={selected ? "text" : "text2"}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: "row", alignSelf: "flex-start", gap: 2, padding: 3, borderRadius: 19 },
  // 32 tall, plus hitSlop to reach 44.
  segment: { minHeight: 32, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", borderRadius: 16 },
  thumb: { boxShadow: "0 1px 2px rgba(13, 26, 36, 0.12)" },
});
