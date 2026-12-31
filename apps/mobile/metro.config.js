const { getSentryExpoConfig } = require("@sentry/react-native/metro");

// Expo's default config (it finds the monorepo itself), plus debug IDs in the bundle, which Bugsink
// matches source maps by.
module.exports = getSentryExpoConfig(__dirname);
