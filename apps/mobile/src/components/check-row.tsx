import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { Text, type } from "@/components/text";
import { useColors } from "@/lib/colors";

/**
 * A picker row: an optional leading mark (`children`), the label and detail, then a check when it's the
 * one chosen, or `trailing` in its place. The chosen row is lit.
 */
export function CheckRow({
  label,
  detail,
  spoken = detail,
  checked,
  onPress,
  trailing,
  children,
}: {
  label: string;
  detail?: string;
  /** What a screen reader says after the label, when it isn't the detail. */
  spoken?: string;
  checked: boolean;
  onPress: () => void;
  trailing?: ReactNode;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken ? `${label}, ${spoken}` : label}
      accessibilityState={{ selected: checked }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: checked ? colors.selected : pressed ? colors.hover : undefined }]}
    >
      {children}
      <View style={styles.text}>
        <Text variant={checked ? "rowStrong" : "row"} numberOfLines={2}>
          {label}
        </Text>
        {detail ? (
          <Text variant="small" color="text2" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing ?? (checked && <SymbolView name={{ ios: "checkmark", android: "check" }} size={17} weight="medium" tintColor={colors.text} />)}
    </Pressable>
  );
}

/** The search field above a picker's rows. */
export function SearchField({ placeholder, value, onChange }: { placeholder: string; value: string; onChange: (text: string) => void }) {
  const colors = useColors();
  return (
    <View style={[styles.search, { backgroundColor: colors.hover }]}>
      <SymbolView name={{ ios: "magnifyingglass", android: "search" }} size={17} tintColor={colors.text2} />
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.text2}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={[type.body, styles.searchInput, { color: colors.text }]}
      />
    </View>
  );
}

/** Case-insensitive match of `search` in any of `fields`; an empty search matches everything. */
export function matches(search: string, ...fields: string[]) {
  const query = search.trim().toLowerCase();
  return !query || fields.some((field) => field.toLowerCase().includes(query));
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, marginHorizontal: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  text: { flex: 1 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, marginHorizontal: 16, paddingHorizontal: 12, borderRadius: 14 },
  // The line height would push the text off centre in a one-line field.
  // As tall as its row: Android measures typed text as having no height.
  searchInput: { flex: 1, alignSelf: "stretch", lineHeight: undefined, paddingVertical: 8 },
});
