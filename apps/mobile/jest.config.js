/** @type {import('jest').Config} */
module.exports = {
  preset: "jest-expo",
  // Reanimated without its native half, which Jest hasn't got.
  resolver: "react-native-reanimated/jest/resolver",
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  testPathIgnorePatterns: ["/node_modules/", "/android/", "/ios/"],
};
