import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { getConvex } from "@/lib/convex";
import { showingIssue } from "@/lib/issue-on-screen";

import { channels, foregroundBehavior, registerForPush, unregisterPush } from "./push";

let mockFixedServer = "https://toban.example.com";
jest.mock("../../app.settings.json", () => ({ get webUrl() { return mockFixedServer; } }));
const mockCalls: string[] = [];
const mockPermission = { current: "granted", canAskAgain: true };
jest.mock("expo-notifications", () => {
  const record = (name: string, result?: unknown) =>
    jest.fn(async (...args: unknown[]) => {
      mockCalls.push(name === "setNotificationChannelAsync" ? `channel:${args[0]}` : name);
      return typeof result === "function" ? result(...args) : result;
    });
  return {
    AndroidImportance: { HIGH: 4 },
    PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
    setNotificationHandler: jest.fn(),
    setNotificationChannelAsync: record("setNotificationChannelAsync"),
    getPermissionsAsync: record("getPermissionsAsync", () => ({ status: mockPermission.current, canAskAgain: mockPermission.canAskAgain })),
    requestPermissionsAsync: record("requestPermissionsAsync", () => ({ status: "granted" })),
    getExpoPushTokenAsync: record("getExpoPushTokenAsync", () => ({ type: "expo", data: "ExponentPushToken[phone]" })),
    setBadgeCountAsync: record("setBadgeCountAsync", () => true),
  };
});
jest.mock("@/lib/convex", () => {
  const client = {
    mutation: jest.fn(async (mutation: unknown) => {
      mockCalls.push(`mutation:${jest.requireActual("convex/server").getFunctionName(mutation)}`);
    }),
  };
  return { getConvex: () => client };
});
const convex = getConvex();
jest.mock("expo-constants", () => ({ expoConfig: { scheme: "kumotoban-dev", extra: { eas: { projectId: "project-1" } } } }));
jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) };
});

/** What push.ts handed expo-notifications at import. */
const handler = jest.mocked(Notifications.setNotificationHandler).mock.calls[0]![0]!;
const tokenKey = "kumotoban-dev_push_token";

/** The next Convex call waits for `finish`; `reached` resolves once it has been made. */
function holdNextMutation() {
  let reach!: () => void;
  let finish!: () => void;
  const reached = new Promise<void>((resolve) => (reach = resolve));
  (convex.mutation as jest.Mock).mockImplementationOnce(async (mutation: unknown) => {
    mockCalls.push(`mutation:${jest.requireActual("convex/server").getFunctionName(mutation)}`);
    reach();
    await new Promise<void>((resolve) => (finish = resolve));
  });
  return { reached, finish: () => finish() };
}

beforeEach(() => {
  SecureStore.setItem(tokenKey, "");
  mockCalls.length = 0;
  mockPermission.current = "granted";
  mockPermission.canAskAgain = true;
  jest.clearAllMocks();
});
afterEach(() => jest.restoreAllMocks());

test("Android: the four channels first, then the token, then the register call", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await registerForPush();
  expect(mockCalls).toEqual([
    "channel:assignments",
    "channel:mentions",
    "channel:comments",
    "channel:status",
    "getPermissionsAsync",
    "getExpoPushTokenAsync",
    "mutation:push:registerToken",
  ]);
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith("status", { name: "Status changes", importance: 4 });
  expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: "project-1", devicePushToken: undefined });
  expect(convex.mutation).toHaveBeenCalledWith(expect.anything(), { token: "ExponentPushToken[phone]", platform: "android" });
  expect(channels.map(([, name]) => name)).toEqual(["Assignments", "Mentions", "Comments", "Status changes"]);
});

test("permission is asked while the system lets the app ask, and a final no registers nothing", async () => {
  const asked = ["getPermissionsAsync", "requestPermissionsAsync", "getExpoPushTokenAsync", "mutation:push:registerToken"];
  mockPermission.current = "undetermined";
  await registerForPush();
  expect(mockCalls).toEqual(asked);

  // Android 13+ on a fresh install: "denied" before the first ask, with canAskAgain still true.
  mockCalls.length = 0;
  mockPermission.current = "denied";
  await registerForPush();
  expect(mockCalls).toEqual(asked);

  mockCalls.length = 0;
  mockPermission.canAskAgain = false;
  await registerForPush();
  expect(mockCalls).toEqual(["getPermissionsAsync"]);
});

test("a token from the token listener is used as is, so it doesn't fire the listener again", async () => {
  const devicePushToken = { type: "ios" as const, data: "apns" };
  await registerForPush(devicePushToken);
  expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: "project-1", devicePushToken });
  expect(convex.mutation).toHaveBeenCalledWith(expect.anything(), { token: "ExponentPushToken[phone]", platform: "ios" });
});

test("sign-out unregisters the registered token once and clears the badge", async () => {
  await registerForPush();
  mockCalls.length = 0;
  await unregisterPush();
  expect(mockCalls).toEqual(["mutation:push:unregisterToken", "setBadgeCountAsync"]);
  expect(convex.mutation).toHaveBeenLastCalledWith(expect.anything(), { token: "ExponentPushToken[phone]" });

  mockCalls.length = 0;
  await unregisterPush();
  expect(mockCalls).toEqual(["setBadgeCountAsync"]);
});

test("a registration under way when sign-out starts doesn't outlive it: its token comes off the server", async () => {
  const registerToken = holdNextMutation();
  const registering = registerForPush();
  await registerToken.reached;
  const unregistering = unregisterPush();
  registerToken.finish();
  await Promise.all([registering, unregistering]);
  expect(mockCalls).toEqual([
    "getPermissionsAsync",
    "getExpoPushTokenAsync",
    "mutation:push:registerToken",
    "mutation:push:unregisterToken",
    "setBadgeCountAsync",
  ]);
  expect(convex.mutation).toHaveBeenCalledWith(expect.anything(), { token: "ExponentPushToken[phone]" });
  expect(SecureStore.getItem(tokenKey)).toBeFalsy();
});

test("a sign-out while the token is fetched: that registration registers nothing", async () => {
  let reached!: () => void;
  let release!: () => void;
  const fetching = new Promise<void>((resolve) => (reached = resolve));
  jest.mocked(Notifications.getExpoPushTokenAsync).mockImplementationOnce(async () => {
    mockCalls.push("getExpoPushTokenAsync");
    reached();
    await new Promise<void>((resolve) => (release = resolve));
    return { type: "expo", data: "ExponentPushToken[phone]" };
  });
  const registering = registerForPush();
  await fetching;
  await unregisterPush();
  release();
  await registering;
  expect(mockCalls).toEqual(["getPermissionsAsync", "getExpoPushTokenAsync", "setBadgeCountAsync"]);
  expect(SecureStore.getItem(tokenKey)).toBeFalsy();
});

test("while signing out, a registration does nothing; once signed out, the next one registers", async () => {
  await registerForPush();
  const unregisterToken = holdNextMutation();
  const unregistering = unregisterPush();
  await unregisterToken.reached;
  mockCalls.length = 0;
  await registerForPush();
  expect(mockCalls).toEqual([]);
  unregisterToken.finish();
  await unregistering;
  expect(SecureStore.getItem(tokenKey)).toBeFalsy();

  mockCalls.length = 0;
  await registerForPush();
  expect(mockCalls).toEqual(["getPermissionsAsync", "getExpoPushTokenAsync", "mutation:push:registerToken"]);
  expect(SecureStore.getItem(tokenKey)).toBe("ExponentPushToken[phone]");
});

test("in the foreground, a push banners unless its issue is on screen", async () => {
  const push = (issueId?: string) => ({ request: { content: { data: { issueId } } } }) as unknown as Notifications.Notification;
  const shown = { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
  expect(foregroundBehavior(push("i1"))).toEqual(shown);

  const leave = showingIssue("i1");
  const hidden = { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false };
  expect(foregroundBehavior(push("i1"))).toEqual(hidden);
  expect(await handler.handleNotification(push("i1"))).toEqual(hidden);
  // Seen on screen, so read: the handler marks the issue's notifications read.
  expect(mockCalls).toEqual(["mutation:notifications:markReadForIssue"]);
  expect(convex.mutation).toHaveBeenLastCalledWith(expect.anything(), { issueId: "i1" });
  mockCalls.length = 0;
  expect(await handler.handleNotification(push("i2"))).toEqual(shown);
  expect(mockCalls).toEqual([]);
  expect(foregroundBehavior(push("i2"))).toEqual(shown);
  expect(foregroundBehavior(push())).toEqual(shown);

  // Opening a linked issue focuses it before the first one's blur.
  const leaveNext = showingIssue("i2");
  leave();
  expect(foregroundBehavior(push("i2")).shouldShowBanner).toBe(false);
  leaveNext();
  expect(foregroundBehavior(push("i1"))).toEqual(shown);
});

// Last in the file: this jest environment's useRealTimers() leaves clearTimeout undefined, so fake timers stay on.
test("offline, sign-out's unregister gives up after 5 s instead of hanging, and keeps the token to retry", async () => {
  await registerForPush();
  jest.useFakeTimers();
  // How the Convex client behaves offline: the call waits for the connection.
  (convex.mutation as jest.Mock).mockImplementationOnce(() => new Promise(() => {}));
  let failed = false;
  const unregistering = unregisterPush().catch((error: Error) => {
    failed = true;
    return error;
  });
  await jest.advanceTimersByTimeAsync(4_999);
  expect(failed).toBe(false);
  await jest.advanceTimersByTimeAsync(1);
  expect(failed).toBe(true);
  expect((await unregistering)?.message).toBe("No answer in 5000 ms");
  expect(Notifications.setBadgeCountAsync).not.toHaveBeenCalled();
  // Still signed in: the phone registers again as before.
  mockCalls.length = 0;
  await registerForPush();
  expect(mockCalls).toContain("mutation:push:registerToken");

  await unregisterPush();
  expect(convex.mutation).toHaveBeenLastCalledWith(expect.anything(), { token: "ExponentPushToken[phone]" });
});


test("the shared app never requests permission or registers a device with a chosen server", async () => {
  mockFixedServer = "";
  try {
    await registerForPush();
    expect(mockCalls).toEqual([]);
  } finally {
    mockFixedServer = "https://toban.example.com";
  }
});
