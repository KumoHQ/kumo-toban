import { Alert } from "react-native";

import { createAuthClient } from "better-auth/react";
import { signOut } from "./auth-client";

const mockCalls: string[] = [];
const mockUnregister = { fails: false };
jest.mock("@/lib/push", () => ({
  unregisterPush: async () => {
    mockCalls.push("unregisterPush");
    if (mockUnregister.fails) throw new Error("offline");
  },
}));
jest.mock("better-auth/react", () => ({
  createAuthClient: jest.fn(() => ({
    signOut: async () => {
      mockCalls.push("signOut");
      return { data: { success: true }, error: null };
    },
  })),
}));
jest.mock("@better-auth/expo/client", () => ({ expoClient: () => ({}) }));
jest.mock("@convex-dev/better-auth/client/plugins", () => ({ convexClient: () => ({}) }));
jest.mock("better-auth/client/plugins", () => ({ emailOTPClient: () => ({}) }));
jest.mock("@/lib/server", () => ({ canChooseServer: true, scheme: "kumotoban-dev", requireServer: () => ({ storagePrefix: "kumotoban-dev" }) }));
jest.mock("@/lib/reinstall", () => ({ clearSessionAfterReinstall: () => {} }));
jest.mock("expo-constants", () => ({ expoConfig: { scheme: "kumotoban-dev" } }));
jest.mock("expo-secure-store", () => ({ setItem: jest.fn() }));

beforeEach(() => {
  mockCalls.length = 0;
  mockUnregister.fails = false;
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

test("sign-out unregisters this phone's push token first, while the session lasts", async () => {
  await signOut();
  expect(mockCalls).toEqual(["unregisterPush", "signOut"]);
  expect(createAuthClient).toHaveBeenCalledWith(expect.objectContaining({ basePath: "/api/auth/phone" }));
  expect(Alert.alert).not.toHaveBeenCalled();
});

test("if the token can't be unregistered, the phone stays signed in, so it never gets someone else's pushes", async () => {
  mockUnregister.fails = true;
  await signOut();
  expect(mockCalls).toEqual(["unregisterPush"]);
  expect(Alert.alert).toHaveBeenCalledWith("Couldn't sign out", "Check your connection and try again.");
});
