import { ConvexBetterAuthProvider } from "@convex-dev/better-auth/react";
import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import * as SplashScreen from "expo-splash-screen";
import { type ComponentProps, useState } from "react";
import { Platform, StatusBar, StyleSheet, useColorScheme } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { AuthGate } from "@/components/auth-gate";
import { RichTextProvider } from "@/components/issue/rich-text";
import { SignInScreen } from "@/components/sign-in-screen";
import { Splash } from "@/components/splash";
import { ActiveWorkspaceProvider } from "@/lib/active-workspace";
import { getAuthClient } from "@/lib/auth-client";
import { useColors } from "@/lib/colors";
import { getConvex } from "@/lib/convex";
import { connectServer, getServer } from "@/lib/server";

// The native splash stays up until the animated one (components/splash.tsx) is drawn under it.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [server, setServer] = useState(getServer);
  const [splash, setSplash] = useState(true);
  const base = useColorScheme() === "dark" ? DarkTheme : DefaultTheme;
  const colors = useColors();
  // What navigation draws itself: the page behind a push, headers and their buttons.
  const theme = { ...base, colors: { ...base.colors, primary: colors.text, background: colors.surface, card: colors.chrome, text: colors.text, border: colors.line } };
  return (
    // Gestures (the Inbox's swipe) need this root.
    <GestureHandlerRootView style={styles.root}>
      {/* Android's status bar icons are white until told otherwise; iOS follows the theme by itself. */}
      {Platform.OS === "android" && <StatusBar barStyle="auto" />}
      {server ? (
        <ConvexBetterAuthProvider
          client={getConvex()}
          // Same typing quirk as apps/web/src/components/providers.tsx: 0.12.x's AuthClient type rejects
          // the client createAuthClient returns. Cast here so callers keep the typed plugin methods.
          authClient={getAuthClient() as unknown as ComponentProps<typeof ConvexBetterAuthProvider>["authClient"]}
        >
          <ActiveWorkspaceProvider>
            <ThemeProvider value={theme}>
              <RichTextProvider>
                <AuthGate showSplash={splash} />
              </RichTextProvider>
            </ThemeProvider>
          </ActiveWorkspaceProvider>
        </ConvexBetterAuthProvider>
      ) : (
        <>
          <SignInScreen onConnect={(origin) => setServer(connectServer(origin))} />
          {splash && <Splash ready signedIn={false} onDone={() => setSplash(false)} />}
        </>
      )}
    </GestureHandlerRootView>
  );
}

export { ErrorBoundary } from "@/components/error-boundary";

const styles = StyleSheet.create({
  root: { flex: 1 },
});
