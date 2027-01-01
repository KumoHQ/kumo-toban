import { renderHook } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import type { ReactNode } from "react";

import { ActiveWorkspaceProvider, chooseWorkspace, useActiveWorkspace } from "./active-workspace";

jest.mock("@/lib/auth-client", () => ({ sessionKeys: () => ({ workspaceKey: "kumotoban-dev_workspace" }) }));
jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) };
});
const mockAuth = { isLoading: false, isAuthenticated: true };
const workspaces = [{ _id: "first" }, { _id: "second" }];
const mockList = { current: workspaces };
jest.mock("convex/react", () => ({
  useConvexAuth: () => mockAuth,
  useQuery: (_query: unknown, args: unknown) => (args === "skip" ? undefined : mockList.current),
}));

test("the stored workspace, while the user can still open it", () => {
  expect(chooseWorkspace(workspaces, "second")).toBe(workspaces[1]);
});

test("the first workspace when none is stored or the stored one is gone", () => {
  expect(chooseWorkspace(workspaces, null)).toBe(workspaces[0]);
  expect(chooseWorkspace(workspaces, "removed")).toBe(workspaces[0]);
});

test("none without workspaces", () => {
  expect(chooseWorkspace([], "second")).toBeUndefined();
});

test("a sign-in after sign-out reads the phone's choice again", async () => {
  const wrapper = ({ children }: { children: ReactNode }) => <ActiveWorkspaceProvider>{children}</ActiveWorkspaceProvider>;
  const { result, rerender } = await renderHook(useActiveWorkspace, { wrapper });
  await rerender({});
  result.current.select(workspaces[1]!._id as never);
  await rerender({});
  expect(result.current.active?._id).toBe("second");

  mockAuth.isAuthenticated = false;
  await rerender({});
  SecureStore.setItem("kumotoban-dev_workspace", ""); // what signOut() and a reinstall leave
  mockAuth.isAuthenticated = true;
  await rerender({});
  expect(result.current.active?._id).toBe("first");
});

test("a fallback is remembered, so a workspace that comes back doesn't take over", async () => {
  SecureStore.setItem("kumotoban-dev_workspace", "second");
  mockList.current = [workspaces[0]!]; // "second" archived or access removed
  const wrapper = ({ children }: { children: ReactNode }) => <ActiveWorkspaceProvider>{children}</ActiveWorkspaceProvider>;
  const { result, rerender } = await renderHook(useActiveWorkspace, { wrapper });
  await rerender({});
  expect(result.current.active?._id).toBe("first");

  mockList.current = workspaces;
  await rerender({});
  expect(result.current.active?._id).toBe("first");
  expect(SecureStore.getItem("kumotoban-dev_workspace")).toBe("first");
});
