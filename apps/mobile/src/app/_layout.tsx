import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import * as SplashScreen from "expo-splash-screen";
import type { ComponentProps } from "react";
import { Platform, StatusBar, StyleSheet, useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AuthGate } from "@/components/auth-gate";
import { RichTextProvider } from "@/components/issue/rich-text";
import { ActiveWorkspaceProvider } from "@/lib/active-workspace";
import { authClient } from "@/lib/auth-client";
import { useColors } from "@/lib/colors";
import { convex } from "@/lib/convex";

// The native splash stays up until the animated one (components/splash.tsx) is drawn under it.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const base = useColorScheme() === "dark" ? DarkTheme : DefaultTheme;
  const colors = useColors();
  // What navigation draws itself: the page behind a push, headers and their buttons.
  const theme = { ...base, colors: { ...base.colors, primary: colors.text, background: colors.surface, card: colors.chrome, text: colors.text, border: colors.line } };
  return (
    // Gestures (the Inbox's swipe) need this root.
    <GestureHandlerRootView style={styles.root}>
      {/* Android's status bar icons are white until told otherwise; iOS follows the theme by itself. */}
      {Platform.OS === "android" && <StatusBar barStyle="auto" />}
      <ConvexBetterAuthProvider
        client={convex}
        // Same typing quirk as apps/web/src/components/providers.tsx: 0.12.x's AuthClient type rejects
        // the client createAuthClient returns. Cast here so callers keep the typed plugin methods.
        authClient={authClient as unknown as ComponentProps<typeof ConvexBetterAuthProvider>["authClient"]}
      >
        <ActiveWorkspaceProvider>
          <ThemeProvider value={theme}>
            <RichTextProvider>
              <AuthGate />
            </RichTextProvider>
          </ThemeProvider>
        </ActiveWorkspaceProvider>
      </ConvexBetterAuthProvider>
    </GestureHandlerRootView>
  );
}

export { ErrorBoundary } from "@/components/error-boundary";

const styles = StyleSheet.create({
  root: { flex: 1 },
});
