import { type MenuAction, type MenuComponentRef, MenuView } from "@expo/ui/community/menu";
import { type ReactNode, useRef } from "react";
import { type ColorValue, Platform, Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { type Palette, useColors } from "@/lib/colors";

/** A native menu: SwiftUI's on iOS, a Material dropdown on Android. */
export type Menu = { actions: MenuAction[]; onSelect: (id: string) => void };

/** A menu to pick one thing from, with the current one checked. Picking that one again does nothing. */
export function pickMenu<T extends string>(choices: { id: T; title: string }[], current: T | undefined, onPick: (id: T) => void): Menu {
  return {
    actions: choices.map(({ id, title }) => ({ id, title, state: id === current ? "on" : "off" })),
    onSelect: (id) => id !== current && onPick(id as T),
  };
}

/** Anything that opens a native menu. A screen reader hears `label`, then `hint`. */
export function MenuTrigger({ menu, label, hint, children }: { menu: Menu; label: string; hint?: string; children: ReactNode }) {
  const ref = useRef<MenuComponentRef>(null);
  return (
    <MenuView ref={ref} actions={menu.actions} onPressAction={({ nativeEvent }) => menu.onSelect(nativeEvent.event)}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={hint}
        // TalkBack can't click a plain view; VoiceOver's tap already reaches the SwiftUI menu.
        accessibilityActions={Platform.OS === "android" ? [{ name: "activate" }] : undefined}
        onAccessibilityAction={({ nativeEvent }) => nativeEvent.actionName === "activate" && ref.current?.show()}
      >
        {children}
      </View>
    </MenuView>
  );
}

/**
 * One of an issue's fields as a chip: a mark (`children`) and its value. An empty one says the field's
 * name instead, paler. With `menu` or `onPress` it changes the field, read as "Priority, High"; with
 * neither it only says it.
 */
export function Chip({
  field,
  value,
  spoken = value ?? "None",
  color,
  hint = `Changes ${field}`,
  menu,
  onPress,
  children,
}: {
  field: string;
  value: string | undefined;
  /** What a screen reader says for the value, when it differs from what's shown. */
  spoken?: string;
  color?: keyof Palette | (ColorValue & {});
  /** What tapping does; "Changes <field>" by default. */
  hint?: string;
  menu?: Menu;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  const label = `${field}, ${spoken}`;
  const chip = (
    <View style={[styles.chip, { borderColor: colors.line, backgroundColor: colors.surface }]}>
      {children}
      <Text variant="uiMedium" color={value === undefined ? "text2" : color} numberOfLines={1} style={styles.value}>
        {value ?? field}
      </Text>
    </View>
  );
  if (menu) {
    return (
      <MenuTrigger menu={menu} label={label} hint={hint}>
        {chip}
      </MenuTrigger>
    );
  }
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={3}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {chip}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={label}>
      {chip}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 38, maxWidth: 260, paddingHorizontal: 12, borderWidth: 1, borderRadius: 19 },
  value: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
