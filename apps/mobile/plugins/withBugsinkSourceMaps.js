const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

// Android release builds upload source maps through scripts/bugsink-sentry-cli.sh,
// which drops the release Bugsink can't take (iOS: AUTO_RELEASE=false in eas.json).
// Mods run in reverse order, so this plugin is listed before "@sentry/react-native"
// in the Expo config (app.config.ts) and appends after Sentry has written sentry.properties.
module.exports = function withBugsinkSourceMaps(config) {
  return withDangerousMod(config, [
    "android",
    (config) => {
      const cli = path.join(config.modRequest.projectRoot, "scripts/bugsink-sentry-cli.sh");
      fs.appendFileSync(path.join(config.modRequest.platformProjectRoot, "sentry.properties"), `\ncli.executable=${cli}\n`);
      return config;
    },
  ]);
};
