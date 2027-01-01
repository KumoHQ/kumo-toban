import { Alert, Linking, Pressable, StyleSheet } from "react-native";

import { Text } from "@/components/text";

const policy = "https://github.com/KumoHQ/kumo-toban/blob/main/docs/mobile-privacy.md";

export function PrivacyLink() {
  function openPolicy() {
    void Linking.openURL(policy).catch(() => Alert.alert("Couldn’t open the privacy policy", policy));
  }

  return (
    <Pressable accessibilityRole="link" accessibilityLabel="Privacy policy" onPress={openPolicy} style={styles.link}>
      <Text color="text2" variant="smallMedium" style={styles.label}>Privacy policy</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 44, alignSelf: "center", justifyContent: "center", paddingHorizontal: 12 },
  label: { textDecorationLine: "underline" },
});
