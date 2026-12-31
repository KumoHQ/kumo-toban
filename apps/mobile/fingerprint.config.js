// The runtime fingerprint decides which EAS Updates a build accepts (app.config.ts). It is computed
// wherever `eas build` / `eas update` runs, so it skips what differs between machines or never
// changes native code: package.json scripts, .gitignore, and the generated android/ and ios/ folders.
/** @type {import('expo/fingerprint').Config} */
const { DEFAULT_SOURCE_SKIPS, SourceSkips } = require("expo/fingerprint");

module.exports = {
  sourceSkips: DEFAULT_SOURCE_SKIPS | SourceSkips.PackageJsonScriptsAll | SourceSkips.GitIgnore,
  ignorePaths: ["android/**/*", "ios/**/*"],
};
