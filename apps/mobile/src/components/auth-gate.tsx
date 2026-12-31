import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useConvexAuth, useQuery } from "convex/react";
import { Stack } from "expo-router";
import { useCallback, useState } from "react";
import { Platform } from "react-native";

import { Splash } from "@/components/splash";
import { useActiveWorkspace } from "@/lib/active-workspace";
import { useColors } from "@/lib/colors";

/** Signed out: sign-in. Signed in: the no-workspace screen, or the tabs and the switcher. */
export function AuthGate() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { workspaces } = useActiveWorkspace();
  const unread = useQuery(api.notifications.getUnreadCounts, isAuthenticated ? {} : "skip");
  const muted = useQuery(api.workspaces.listMuted, isAuthenticated ? {} : "skip");
  // Signed in counts once the workspace list is in, so sign-in doesn't hand over to an empty screen, and what
  // the Inbox tab's badge needs: iOS 26 clips every tab's label when a badge comes while the bar first shows.
  const signedIn = isAuthenticated && workspaces !== undefined && unread !== undefined && muted !== undefined;
  const ready = !isLoading && (!isAuthenticated || signedIn);
  // Over the app at launch, until it knows which screen to show.
  const [splash, setSplash] = useState(true);
  const splashDone = useCallback(() => setSplash(false), []);
  const colors = useColors();
  /** A sheet that slides over the page, as tall as what's in it. */
  const sheet = {
    presentation: "formSheet",
    sheetAllowedDetents: "fitToContents",
    sheetGrabberVisible: true,
    sheetCornerRadius: 28,
    contentStyle: { backgroundColor: colors.surface },
  } as const;
  /** One with a list to search: half the page, or all of it. */
  const tallSheet = { ...sheet, sheetAllowedDetents: [0.62, 1] };
  return (
    <>
      {/* Under the splash the app goes to its first screen at once, so no slide shows when it lifts. */}
      <Stack screenOptions={{ headerShown: false, animation: splash ? "none" : "default" }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && workspaces.length === 0}>
          <Stack.Screen name="no-workspace" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && workspaces.length > 0}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="workspaces" options={sheet} />
          {/* Quick-create. */}
          <Stack.Screen name="new-issue" options={{ presentation: "modal", contentStyle: sheet.contentStyle }} />
          {/* Opened from an issue's rich text. */}
          <Stack.Screen name="person" options={sheet} />
          <Stack.Screen name="image" options={{ presentation: "fullScreenModal", animation: "fade" }} />
          <Stack.Screen name="video" options={{ presentation: "fullScreenModal" }} />
          {/* The issue screen's pickers. */}
          <Stack.Screen name="status" options={sheet} />
          <Stack.Screen name="role" options={tallSheet} />
          <Stack.Screen name="move" options={tallSheet} />
          <Stack.Screen
            name="due-date"
            // iOS shows the calendar in a sheet; Android's date dialog needs only a see-through screen under it.
            options={Platform.OS === "ios" ? sheet : { presentation: "transparentModal", animation: "none" }}
          />
        </Stack.Protected>
        {/*
         * An issue's web link. Never guarded: a link that launches the app lands before the
         * session is known, and a guard would drop it. The screen signs in itself, then waits for the workspaces.
         */}
        <Stack.Screen name="open/[slug]/[identifier]" />
      </Stack>
      {splash && <Splash ready={ready} signedIn={signedIn} onDone={splashDone} />}
    </>
  );
}
