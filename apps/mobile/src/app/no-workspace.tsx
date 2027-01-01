import { StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { ServerControls } from "@/components/server-controls";
import { EmptyState } from "@/components/sky";
import { signOut } from "@/lib/auth-client";
import { useColors } from "@/lib/colors";

/** Signed in, but in no workspace the phone can open: an unknown email, or removed from all. */
export default function NoWorkspaceScreen() {
  const colors = useColors();
  return (
    <View style={[styles.content, { backgroundColor: colors.surface }]}>
      <EmptyState title="You're not in a workspace yet" text="Ask an admin to invite you.">
        <Button title="Sign out" onPress={signOut} />
        <ServerControls />
      </EmptyState>
    </View>
  );
}

const styles = StyleSheet.create({ content: { flex: 1, justifyContent: "center" } });
