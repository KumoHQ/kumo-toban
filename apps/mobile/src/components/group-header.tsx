import type { StatusMarkKind } from "@kumo-toban/backend/convex/lib/statusMark";
import { SymbolView } from "expo-symbols";
import { Pressable, StyleSheet, View } from "react-native";

import { StatusMark } from "@/components/marks";
import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";

/**
 * The heading of a group in a list: its mark, name and count, then what the group means. With
 * `onToggle` it opens and closes the group. `first` is the one under the sheet's round corners.
 */
export function GroupHeader({
  title,
  count,
  hint,
  mark,
  first,
  open,
  onToggle,
}: {
  title: string;
  count?: number;
  hint?: string;
  mark?: StatusMarkKind;
  first?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const colors = useColors();
  const label = [title, count, hint].filter((part) => part !== undefined).join(", ");
  const content = (
    <>
      {mark && <StatusMark kind={mark} />}
      <Text variant="section">{title}</Text>
      {count !== undefined && (
        <Text color="text2" style={styles.count}>
          {count}
        </Text>
      )}
      <View style={styles.space} />
      {hint && (
        <Text variant="small" color="text2" numberOfLines={1} style={styles.hint}>
          {hint}
        </Text>
      )}
      {onToggle && (
        <SymbolView
          name={open ? { ios: "chevron.up", android: "expand_less" } : { ios: "chevron.down", android: "expand_more" }}
          size={14}
          tintColor={colors.text2}
        />
      )}
    </>
  );
  const style = [styles.header, first && styles.first, { backgroundColor: colors.surface }];
  return onToggle ? (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: !!open }} onPress={onToggle} style={style}>
      {content}
    </Pressable>
  ) : (
    <View accessible accessibilityRole="header" accessibilityLabel={label} style={style}>
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingHorizontal: 16 },
  first: { minHeight: 30, paddingBottom: 8 },
  count: { fontVariant: ["tabular-nums"] },
  space: { flex: 1 },
  hint: { flexShrink: 1 },
});
