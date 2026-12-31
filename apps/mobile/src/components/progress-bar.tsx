import { StyleSheet, View } from "react-native";

import { type Palette, useColors } from "@/lib/colors";

/** Parts of a whole, drawn as one rounded bar. What is left over stays grey, or dashed when nothing has started. Write the numbers beside it. */
export function ProgressBar({ parts, total }: { parts: { count: number; color: keyof Palette }[]; total: number }) {
  const colors = useColors();
  const filled = parts.filter((part) => part.count > 0);
  if (filled.length === 0) return <View aria-hidden style={[styles.bar, styles.dashed, { borderColor: colors.control }]} />;
  const rest = total - filled.reduce((sum, part) => sum + part.count, 0);
  return (
    <View aria-hidden style={styles.bar}>
      {filled.map((part) => (
        <View key={part.color} style={{ flex: part.count, backgroundColor: colors[part.color] }} />
      ))}
      {rest > 0 && <View style={{ flex: rest, backgroundColor: colors.line }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", gap: 2, height: 8, borderRadius: 4, overflow: "hidden" },
  dashed: { height: 7, borderWidth: 1, borderStyle: "dashed" },
});
