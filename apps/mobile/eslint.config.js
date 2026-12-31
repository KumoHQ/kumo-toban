// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");
const globals = require("globals");

// Jest runs on Node, which has these, so only the device would show the crash.
const hermes = "Hermes in this React Native build lacks it, so the app crashes on device.";

module.exports = defineConfig([
  expoConfig,
  { ignores: ["dist/*", "android/*", "ios/*"] },
  // Node scripts and their Jest tests, outside the app bundle.
  { files: ["scripts/**"], languageOptions: { globals: { ...globals.node, ...globals.jest } } },
  {
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name=/^(toSorted|toReversed|toSpliced|with|findLast|findLastIndex)$/]",
          message: `${hermes} Copy, then use the mutating method: [...items].sort(), .reverse(), .splice(); findLast with a reversed copy.`,
        },
      ],
      "no-restricted-properties": [
        "error",
        { object: "Object", property: "groupBy", message: hermes },
        { object: "Map", property: "groupBy", message: hermes },
        { object: "Array", property: "fromAsync", message: hermes },
      ],
    },
  },
]);
