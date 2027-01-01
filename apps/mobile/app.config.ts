import type { ExpoConfig } from "expo/config";

// Whose app this is: name, ids and addresses. "" turns that part off. See docs/self-hosting.md.
import settings from "./app.settings.json";

// Two installable variants. APP_VARIANT comes from the eas.json build profile and the
// `dev` script; unset means production, so `eas update` for production builds needs nothing extra.
const IS_DEV = process.env.APP_VARIANT === "development";
const APP_ID = IS_DEV ? `${settings.appId}.dev` : settings.appId;
// Only a build locked to one server can claim verified links for its domain.
const WEB_HOST = settings.webUrl && new URL(settings.webUrl).host;

const config: ExpoConfig = {
  name: IS_DEV ? "Kumo Dev" : settings.name,
  slug: settings.slug,
  owner: settings.expoOwner || undefined,
  version: WEB_HOST ? "1.0.0" : "1.0.1",
  // A build only takes EAS Updates made for the same native code.
  runtimeVersion: { policy: "fingerprint" },
  // EAS Update for this project. Production and internal builds get channel production from eas.json.
  // Preview builds have no channel, so they keep their own JS; development builds load JS from Metro.
  updates: settings.easProjectId ? { url: `https://u.expo.dev/${settings.easProjectId}` } : undefined,
  orientation: "portrait",
  icon: IS_DEV ? "./assets/icon-dev.png" : "./assets/icon.png",
  scheme: IS_DEV ? `${settings.scheme}-dev` : settings.scheme,
  userInterfaceStyle: "automatic",
  ios: {
    icon: {
      light: IS_DEV ? "./assets/icon-dev.png" : "./assets/icon.png",
      dark: IS_DEV ? "./assets/icon-dev-dark.png" : "./assets/icon-dark.png",
      tinted: "./assets/icon-tinted.png",
    },
    bundleIdentifier: APP_ID,
    deploymentTarget: "26.0",
    // Phone layouts only: iPads run the scaled iPhone app.
    supportsTablet: false,
    infoPlist: {
      // Only HTTPS, WSS and the keychain.
      ITSAppUsesNonExemptEncryption: false,
    },
    // Issue links on the web open the production app; apps/web serves the AASA file.
    ...(!IS_DEV && WEB_HOST && { associatedDomains: [`applinks:${WEB_HOST}`] }),
  },
  android: {
    package: APP_ID,
    ...(!WEB_HOST && {
      versionCode: 2,
      allowBackup: false,
      ...(!IS_DEV && { blockedPermissions: ["android.permission.SYSTEM_ALERT_WINDOW", "android.permission.POST_NOTIFICATIONS"] }),
    }),
    adaptiveIcon: {
      foregroundImage: IS_DEV ? "./assets/adaptive-foreground-dev.png" : "./assets/adaptive-foreground.png",
      backgroundImage: "./assets/adaptive-background.png",
      monochromeImage: "./assets/adaptive-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    // FCM for push. Commit the file (every APK ships it), so CI's fingerprint matches the build's.
    googleServicesFile: settings.googleServicesFile || undefined,
    // The same for Android App Links, verified by apps/web's assetlinks.json. pathPattern is a simple
    // glob: `.*` runs to the next `/`, so this is `/<workspace>/issue/<anything>`.
    ...(!IS_DEV && WEB_HOST && {
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          data: [{ scheme: "https", host: WEB_HOST, pathPattern: "/.*/issue/.*" }],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    }),
  },
  plugins: [
    "expo-router",
    // Onest, one file a weight (components/text.tsx uses their names).
    ["expo-font", { fonts: ["./assets/fonts/Onest-Regular.ttf", "./assets/fonts/Onest-Medium.ttf", "./assets/fonts/Onest-SemiBold.ttf"] }],
    [
      "expo-splash-screen",
      // The first frame of the animated one (components/splash.tsx), which takes over from it: same cloud, size and colours.
      {
        image: "./assets/splash.png",
        imageWidth: 152,
        resizeMode: "contain",
        backgroundColor: "#FFC629",
        dark: { image: "./assets/splash-dark.png", backgroundColor: "#0D1419" },
      },
    ],
    [
      "expo-image-picker",
      {
        cameraPermission: `${settings.name} uses the camera to attach photos to comments.`,
        photosPermission: `${settings.name} uses your photos to attach them to comments.`,
        // Photos only: no video, so no microphone.
        microphonePermission: false,
      },
    ],
    // Push. Android's small icon is the white cloud, tinted with the web's `sky` blue.
    ["expo-notifications", { enableRemoteNotifications: Boolean(WEB_HOST), icon: "./assets/notification-icon.png", color: "#186599" }],
    // `sky` in lib/colors.ts, light and dark.
    ["./plugins/withAccentColor", { light: "#186599", dark: "#74BBF0" }],
    // Crash reports and source maps go to Bugsink. Mods run in reverse order, so this one is
    // listed before "@sentry/react-native" and edits the sentry.properties Sentry writes.
    ...(settings.sentryUrl
      ? ([
          "./plugins/withBugsinkSourceMaps",
          [
            "@sentry/react-native",
            // sentry-cli needs both, Bugsink uses neither: `bugsinkhasnoorgs` is its fixed placeholder, and it
            // matches source maps by debug ID, not project. Set the upload URL as SENTRY_URL in eas.json.
            { url: settings.sentryUrl, organization: "bugsinkhasnoorgs", project: settings.slug },
          ],
        ] satisfies ExpoConfig["plugins"])
      : []),
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    // Shared by both variants. `eas init` can't write it here, because this config is TypeScript.
    eas: { projectId: settings.easProjectId || undefined },
  },
};

export default config;
