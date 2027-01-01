import { useState } from "react";
import { StyleSheet, TextInput } from "react-native";

import { PrivacyLink } from "@/components/privacy-link";
import { Button } from "@/components/button";
import { Text, type } from "@/components/text";
import { useColors } from "@/lib/colors";
import { checkServer, serverOrigin } from "@/lib/server-address";

export function ServerForm({ onConnect, onFocusChange }: { onConnect: (origin: string) => void; onFocusChange: (focused: boolean) => void }) {
  const colors = useColors();
  const [address, setAddress] = useState("");
  const [focused, setFocused] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string>();

  function focus(value: boolean) {
    setFocused(value);
    onFocusChange(value);
  }

  async function connect() {
    if (checking) return;
    const origin = serverOrigin(address);
    if (!origin) return setError("Enter an HTTPS address without a path, like https://toban.example.com.");
    setError(undefined);
    setChecking(true);
    try {
      if (!(await checkServer(origin))) {
        setError("Couldn’t find a compatible Kumo Toban server. Check the address or ask your admin to update the server.");
        return;
      }
      onConnect(origin);
    } catch {
      setError("Couldn’t connect. Check the address, your connection and the server’s HTTPS certificate.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <Text accessibilityRole="header" variant="largeTitle">Connect to your server</Text>
      <Text color="text2" style={styles.lead}>Enter the address you use to open Kumo Toban in a browser.</Text>
      <Text variant="smallMedium" aria-hidden>Server address</Text>
      <TextInput
        accessibilityLabel="Server address"
        placeholder="https://toban.example.com"
        placeholderTextColor={colors.text3}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        returnKeyType="go"
        editable={!checking}
        value={address}
        onChangeText={(value) => { setError(undefined); setAddress(value); }}
        onFocus={() => focus(true)}
        onBlur={() => focus(false)}
        onSubmitEditing={connect}
        style={[type.body, styles.input, { color: colors.text, borderColor: focused ? colors.text : colors.control }]}
      />
      {error && <Text accessibilityRole="alert" variant="small" color="red">{error}</Text>}
      <Button kind="primary" title={checking ? "Connecting…" : "Connect"} busy={checking} disabled={!address.trim()} onPress={connect} />
      <Text variant="small" color="text2" style={styles.hint}>Only connect to a server you trust. Your sign-in code and work data go to that server.</Text>
      <PrivacyLink />
    </>
  );
}

const styles = StyleSheet.create({
  lead: { marginTop: -6, marginBottom: 10 },
  input: { minHeight: 52, borderWidth: 1.5, borderRadius: 14, borderCurve: "continuous", paddingHorizontal: 16, lineHeight: undefined },
  hint: { textAlign: "center", paddingHorizontal: 12 },
});
