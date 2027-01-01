import type { ErrorBoundaryProps } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { ServerControls } from "@/components/server-controls";
import { EmptyState } from "@/components/sky";
import { useColors } from "@/lib/colors";
import { reportError } from "@/lib/crash";

/**
 * The root layout's boundary. Anything thrown under the root, e.g. a query the deployed backend
 * doesn't have yet: a retry instead of a crash at every launch.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const colors = useColors();
  useEffect(() => SplashScreen.hide(), []);
  // Caught here, it never reaches the global handler. Not a ConvexError, e.g. an expired session.
  useEffect(() => reportError(error), [error]);
  return (
    <View style={[styles.error, { backgroundColor: colors.surface }]}>
      <EmptyState title="Something went wrong" text="Check your connection and try again.">
        <Button title="Retry" onPress={retry} />
        <ServerControls />
      </EmptyState>
    </View>
  );
}

const styles = StyleSheet.create({ error: { flex: 1, justifyContent: "center" } });
