import { StyleSheet, View } from "react-native";

import { PrivacyLink } from "@/components/privacy-link";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { canChooseServer, confirmForgetServer, forgetServer, getServer } from "@/lib/server";

export function ServerControls({ signedOut = false }: { signedOut?: boolean }) {
  const server = canChooseServer && getServer();
  if (!server) return null;
  return (
    <View style={styles.content}>
      <Text variant="small" color="text2" style={styles.address}>{server.webUrl}</Text>
      <Button title="Change server" onPress={signedOut ? forgetServer : confirmForgetServer} />
      <PrivacyLink />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { alignItems: "center" },
  address: { textAlign: "center" },
});
