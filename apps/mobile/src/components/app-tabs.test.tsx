import { router, Slot, Stack } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";

import { AppTabs } from "./app-tabs";

// Workspace "a" has 3 unread; mockMuted decides whether it's muted.
let mockMuted: string[] = [];
jest.mock("convex/react", () => {
  const { getFunctionName } = jest.requireActual("convex/server");
  return {
    useQuery: (query: unknown) =>
      getFunctionName(query) === "workspaces:listMuted" ? mockMuted : { total: 3, byWorkspace: { a: 3 } },
  };
});
jest.mock("@/lib/active-workspace", () => ({ useActiveWorkspace: () => ({ active: { _id: "a", name: "A" } }) }));

/** The native tab screens' props, in tab-bar order. */
function tabs(node: unknown): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap(tabs);
  if (!node || typeof node !== "object") return [];
  const { type, props, children } = node as { type: string; props: Record<string, unknown>; children: unknown[] | null };
  return type.startsWith("RNSTabsScreen") ? [props] : (children ?? []).flatMap(tabs);
}

async function renderTabs() {
  const empty = () => null;
  // Each tab is a folder with its own stack (TabStack); a Slot stands in for it here.
  const tab = (name: string) => ({ [`${name}/_layout`]: () => <Slot />, [`${name}/index`]: empty });
  await renderRouter({ _layout: AppTabs, ...tab("(inbox)"), ...tab("my-issues"), ...tab("projects"), ...tab("search") });
  return tabs(screen.toJSON());
}

test("Inbox, My issues and Projects, then search as the last tab", async () => {
  expect((await renderTabs()).map(({ title, role }) => [title, role])).toEqual([
    ["Inbox", undefined],
    ["My issues", undefined],
    ["Projects", undefined],
    ["Search", "search"],
  ]);
});

test("the Inbox badge shows the active workspace's unread count", async () => {
  mockMuted = [];
  expect((await renderTabs()).map(({ badgeValue }) => badgeValue)).toEqual(["3", undefined, undefined, undefined]);
});

test("a muted workspace shows no badge", async () => {
  mockMuted = ["a"];
  expect((await renderTabs())[0].badgeValue).toBeUndefined();
});

test("an open issue takes the tab bar's place, also under a sheet", async () => {
  const empty = () => null;
  const tab = (name: string) => ({ [`(tabs)/${name}/_layout`]: () => <Slot />, [`(tabs)/${name}/index`]: empty });
  await renderRouter({
    _layout: () => <Stack />,
    status: empty,
    "(tabs)/_layout": AppTabs,
    ...tab("(inbox)"),
    ...tab("my-issues"),
    ...tab("projects"),
    ...tab("search"),
    "(tabs)/projects/issue/[id]": empty,
  });
  const hidden = () => /"tabBarHidden":true/.test(JSON.stringify(screen.toJSON()));
  expect(hidden()).toBe(false);
  await act(async () => router.push("/projects/issue/1"));
  expect(hidden()).toBe(true);
  await act(async () => router.push("/status"));
  expect(screen).toHavePathname("/status");
  expect(hidden()).toBe(true);
  await act(async () => router.back());
  await act(async () => router.push("/projects"));
  expect(hidden()).toBe(false);
});
