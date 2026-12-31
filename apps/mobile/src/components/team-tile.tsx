import { StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { useColors } from "@/lib/colors";

/** A Team's square with its first letter. Say the name beside it: screen readers skip it. */
export function TeamTile({ name }: { name: string | undefined }) {
  const colors = useColors();
  return (
    <View aria-hidden style={[styles.tile, { backgroundColor: colors.text2 }]}>
      <Text variant="smallStrong" color="surface" allowFontScaling={false} style={styles.letter}>
        {name?.[0]?.toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: 18, height: 18, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  letter: { fontSize: 11, lineHeight: 14 },
});
