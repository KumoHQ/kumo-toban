import { renderHook } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";

import { registerForPush } from "@/lib/push";

import { usePush } from "./use-push";

const mockResponse: { current: unknown } = { current: null };
const mockTokenListener: { current?: (token: unknown) => void } = {};
const mockRemove = jest.fn();
jest.mock("expo-notifications", () => ({
  useLastNotificationResponse: () => mockResponse.current,
  clearLastNotificationResponse: jest.fn(),
  setBadgeCountAsync: jest.fn(async () => true),
  addPushTokenListener: (listener: (token: unknown) => void) => {
    mockTokenListener.current = listener;
    return { remove: mockRemove };
  },
}));
jest.mock("@/lib/push", () => ({ registerForPush: jest.fn(async () => undefined) }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
const mockCounts: { current?: { total: number } } = {};
jest.mock("convex/react", () => ({ useQuery: () => mockCounts.current }));
const workspaces = [{ _id: "a" }, { _id: "b" }];
const mockActive: { current?: { _id: string } } = { current: workspaces[0] };
const mockSelect = jest.fn((id: string) => {
  mockActive.current = workspaces.find((w) => w._id === id);
});
jest.mock("@/lib/active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaces, active: mockActive.current, select: mockSelect }),
}));

/** A tapped push, as the backend sends its `data`. */
const tap = (identifier: string, data: Record<string, unknown>) => ({
  actionIdentifier: "expo.modules.notifications.actions.DEFAULT",
  notification: { request: { identifier, content: { data } } },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockResponse.current = null;
  mockCounts.current = undefined;
  mockActive.current = workspaces[0];
});

test("registers on mount, and again with each new token from the push service", async () => {
  const { unmount } = await renderHook(usePush);
  expect(registerForPush).toHaveBeenCalledWith(undefined);
  const token = { type: "android", data: "fcm-2" };
  mockTokenListener.current!(token);
  expect(registerForPush).toHaveBeenLastCalledWith(token);
  await unmount();
  expect(mockRemove).toHaveBeenCalled();
});

test("the icon badge follows the unread total while open", async () => {
  const { rerender } = await renderHook(usePush);
  expect(Notifications.setBadgeCountAsync).not.toHaveBeenCalled(); // still loading
  mockCounts.current = { total: 3 };
  await rerender({});
  expect(Notifications.setBadgeCountAsync).toHaveBeenLastCalledWith(3);
  mockCounts.current = { total: 0 };
  await rerender({});
  expect(Notifications.setBadgeCountAsync).toHaveBeenLastCalledWith(0);
});

test("a comment push from another workspace switches to it, then opens the issue at the comment, once", async () => {
  mockResponse.current = tap("n1", {
    url: "/beta/issue/KUMO-61", workspaceId: "b", issueId: "i1", notificationId: "x", commentId: "c1",
  });
  const { rerender } = await renderHook(usePush);
  expect(mockSelect).toHaveBeenCalledWith("b");
  expect(router.push).not.toHaveBeenCalled(); // not before the switch has landed

  await rerender({});
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/issue/[id]",
    params: { id: "i1", identifier: "KUMO-61", commentId: "c1" },
  });
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();

  await rerender({});
  expect(router.push).toHaveBeenCalledTimes(1);
});

test("a status push in the active workspace opens the issue at the top", async () => {
  mockResponse.current = tap("n2", { url: "/acme/issue/KUMO-63", workspaceId: "a", issueId: "i2", notificationId: "y" });
  await renderHook(usePush);
  expect(mockSelect).not.toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith({ pathname: "/issue/[id]", params: { id: "i2", identifier: "KUMO-63" } });
});
