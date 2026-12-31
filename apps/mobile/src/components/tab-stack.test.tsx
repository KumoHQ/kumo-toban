import { type Href, router } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";
import { Text } from "react-native";

import { AppTabs } from "./app-tabs";
import { TabStack } from "./tab-stack";

jest.mock("convex/react", () => ({ useQuery: () => undefined }));
// The active workspace as a tiny store, so the test can switch it.
jest.mock("@/lib/active-workspace", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  let active = { _id: "a", name: "A" };
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener));
  return {
    useActiveWorkspace: () => ({ active: useSyncExternalStore(subscribe, () => active) }),
    mockSwitchTo: (next: typeof active) => {
      active = next;
      listeners.forEach((listener) => listener());
    },
  };
});
const { mockSwitchTo } = jest.requireMock("@/lib/active-workspace");

/** The app's tabs, each a TabStack whose first screen is its name. */
async function renderTabs() {
  const tab = (name: string) => ({
    [`${name}/_layout`]: () => <TabStack title={name} />,
    [`${name}/index`]: () => <Text>{name}</Text>,
  });
  await renderRouter(
    {
      _layout: AppTabs,
      ...tab("(inbox)"),
      ...tab("my-issues"),
      ...tab("projects"),
      ...tab("search"),
      "my-issues/detail": () => <Text>detail</Text>,
    },
    { initialUrl: "/my-issues" },
  );
}

test("switching workspace keeps the tab and returns it to its first screen", async () => {
  await renderTabs();
  await act(async () => router.push("/my-issues/detail" as Href));
  expect(screen).toHavePathname("/my-issues/detail");

  await act(async () => mockSwitchTo({ _id: "b", name: "B" }));
  expect(screen).toHavePathname("/my-issues");
});

test("the header has the account button and New issue", async () => {
  await renderTabs();
  // Every mounted tab has its own header.
  expect(screen.getAllByRole("button", { name: /^Switch workspace or sign out \(/ })[0]).toBeOnTheScreen();
  expect(screen.getAllByRole("button", { name: "New issue" })[0]).toBeOnTheScreen();
});
