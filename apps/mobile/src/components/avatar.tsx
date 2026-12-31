import { avatarIndex } from "@kumo-toban/backend/convex/lib/crew";
import { Image, StyleSheet, View } from "react-native";

import { fonts, Text } from "@/components/text";
import { peopleColors, useColors } from "@/lib/colors";

export type Person = { _id: string; name?: string | null; avatarUrl?: string | null };

/**
 * A person: their photo, else their initials. Solid with a sun ring while they have the issue, quiet
 * otherwise, and a dashed circle for nobody. `solid` is their colour without the ring, for people away
 * from a crew. Say the name beside it: screen readers skip it.
 */
export function Avatar({
  person,
  size,
  hasIt = false,
  solid = hasIt,
}: {
  person: Person | null | undefined;
  size: number;
  hasIt?: boolean;
  solid?: boolean;
}) {
  const colors = useColors();
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (!person) return <View aria-hidden style={[styles.nobody, circle, { borderColor: colors.control }]} />;
  const initials = person.name
    ?.split(/\s+/)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <View
      aria-hidden
      style={[
        styles.avatar,
        circle,
        { backgroundColor: solid ? peopleColors[avatarIndex(person._id)] : colors.line },
        hasIt && { outlineWidth: size > 28 ? 3 : 2.5, outlineColor: colors.sun, outlineStyle: "solid" },
      ]}
    >
      {person.avatarUrl ? (
        <Image source={{ uri: person.avatarUrl }} style={[circle, !solid && styles.quiet]} />
      ) : (
        <Text
          allowFontScaling={false}
          variant="smallStrong"
          color={solid ? "white" : "text2"}
          style={[styles.initials, { fontSize: size * 0.4, lineHeight: size * 0.5 }]}
        >
          {initials}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: "center", justifyContent: "center" },
  nobody: { borderWidth: 1, borderStyle: "dashed" },
  quiet: { opacity: 0.55 },
  initials: { fontFamily: fonts.semibold, letterSpacing: 0 },
});
