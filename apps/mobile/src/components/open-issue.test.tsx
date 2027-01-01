import { router, useLocalSearchParams } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import * as WebBrowser from "expo-web-browser";
import { Alert, Text } from "react-native";

import * as inboxLayout from "@/app/(tabs)/(inbox)/_layout";

import { AppTabs } from "./app-tabs";
import { AuthGate } from "./auth-gate";
import { NewIssueSheet } from "./new-issue";
import { OpenIssueScreen } from "./open-issue";
import { TabStack } from "./tab-stack";

type Workspace = { _id: string; name: string; slug: string };
type State = {
  auth: { isLoading: boolean; isAuthenticated: boolean };
  workspaces: Workspace[] | undefined;
  activeId: string | undefined;
  /** findByIdentifier still loading. */
  looking: boolean;
};

// The session, the workspaces and the active one as a tiny store, so a test can sign in or switch.
const acme = { _id: "w1", name: "Acme", slug: "acme" };
const beta = { _id: "w2", name: "Beta", slug: "beta" };
const signedIn = { isLoading: false, isAuthenticated: true };
let mockState: State;
const mockListeners = new Set<() => void>();
function mockSubscribe(listener: () => void) {
  mockListeners.add(listener);
  return () => void mockListeners.delete(listener);
}
function mockUseState(): State {
  return jest.requireActual("react").useSyncExternalStore(mockSubscribe, () => mockState);
}
function set(patch: Partial<State>) {
  mockState = { ...mockState, ...patch };
  mockListeners.forEach((listener) => listener());
}
const mockSelect = jest.fn((id: string) => set({ activeId: id }));

// Each workspace's issues by identifier; anything else is null (missing, or hidden from you).
const mockIssues: Record<string, Record<string, { _id: string; identifier: string; title: string }>> = {
  w1: { "ACME-1": { _id: "i1", identifier: "ACME-1", title: "Fix login" } },
  w2: { "BETA-2": { _id: "i2", identifier: "BETA-2", title: "Ship it" } },
};
jest.mock("convex/react", () => {
  const { getFunctionName } = jest.requireActual("convex/server");
  const reads: Record<string, (args: { workspaceId: string; identifier: string }) => unknown> = {
    "issues:findByIdentifier": ({ workspaceId, identifier }) =>
      mockState.looking ? undefined : (mockIssues[workspaceId]?.[identifier] ?? null),
    "auth:getCurrentUser": () => ({ name: "Me" }),
    "notifications:getUnreadCounts": () => ({ total: 0, byWorkspace: {} }),
    "workspaces:listMuted": () => [],
    // Quick-create's.
    "teams:list": () => [{ _id: "t1", name: "Dev" }],
    "projects:list": () => [],
  };
  return {
    useConvexAuth: () => mockUseState().auth,
    useQuery: (query: unknown, args: never) => {
      mockUseState();
      return args === "skip" ? undefined : reads[getFunctionName(query)]?.(args);
    },
    useMutation: () => Object.assign(jest.fn(), { withOptimisticUpdate: () => jest.fn() }),
  };
});
jest.mock("@/lib/active-workspace", () => ({
  useActiveWorkspace: () => {
    const { workspaces, activeId } = mockUseState();
    return { workspaces, active: workspaces?.find((w) => w._id === activeId) ?? workspaces?.[0], select: mockSelect };
  },
}));
jest.mock("@/lib/server", () => ({ getServer: () => ({ webUrl: "https://kumo.example.com/" }), requireServer: () => ({ webUrl: "https://kumo.example.com/" }) }));
jest.mock("@/components/sign-in-screen", () => {
  const { Text } = jest.requireActual("react-native");
  return { SignInScreen: () => <Text>sign-in form</Text> };
});
// Its drawing needs Reanimated, which can't load under Jest.
jest.mock("@/components/splash", () => ({ Splash: () => null }));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "opened" })) }));
jest.mock("@/lib/auth-client", () => ({ sessionKeys: () => ({ lastTeamKey: "kumotoban-dev_last_team" }) }));

beforeEach(() => {
  mockState = { auth: signedIn, workspaces: [acme, beta], activeId: "w1", looking: false };
});
afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

function IssueStub() {
  const { id, identifier, title } = useLocalSearchParams<{ id: string; identifier: string; title: string }>();
  return <Text>{`issue ${id} ${identifier} ${title}`}</Text>;
}

/** The real gate, tabs and tab stacks; the Inbox's issue screen is a stub showing its params. */
async function renderApp(initialUrl = "/") {
  const tab = (name: string, title: string) => ({
    [`(tabs)/${name}/_layout`]: () => <TabStack title={title} />,
    [`(tabs)/${name}/index`]: () => <Text>{title} list</Text>,
  });
  await renderRouter(
    {
      _layout: AuthGate,
      "sign-in": () => <Text>sign-in</Text>,
      "no-workspace": () => <Text>no-workspace</Text>,
      "(tabs)/_layout": AppTabs,
      ...tab("(inbox)", "Inbox"),
      // The real one, for its anchor.
      "(tabs)/(inbox)/_layout": inboxLayout,
      "(tabs)/(inbox)/issue/[id]": IssueStub,
      ...tab("my-issues", "My issues"),
      ...tab("projects", "Projects"),
      ...tab("search", "Search"),
      "new-issue": NewIssueSheet,
      ...Object.fromEntries(["workspaces", "person", "image", "video", "status", "role", "move", "due-date"].map((name) => [name, () => null])),
      "open/[slug]/[identifier]": OpenIssueScreen,
    },
    { initialUrl },
  );
}

/** A link arriving while the app runs, as +native-intent hands it over. */
const follow = (path: string) => act(() => router.push(path as never));

test("a link to the active workspace's issue opens it in Inbox, over the list, from any tab", async () => {
  await renderApp("/my-issues");
  await follow("/open/acme/ACME-1");
  expect(screen).toHavePathname("/issue/i1");
  expect(screen.getByText("issue i1 ACME-1 Fix login")).toBeOnTheScreen();
  expect(mockSelect).not.toHaveBeenCalled();
  // Back leads to the Inbox list, and no further: the link left nothing behind.
  await act(() => router.back());
  expect(screen).toHavePathname("/");
  expect(screen.getByText("Inbox list")).toBeOnTheScreen();
  expect(router.canGoBack()).toBe(false);
});

test("a link to another of your workspaces switches to it, then opens the issue", async () => {
  // Another workspace's issue is open: the switch returns Inbox to its list before the link's issue opens.
  await renderApp("/issue/i1");
  expect(screen.getByText("issue i1 undefined undefined")).toBeOnTheScreen();
  await follow("/open/beta/BETA-2");
  expect(mockSelect).toHaveBeenCalledTimes(1);
  expect(mockSelect).toHaveBeenCalledWith("w2");
  expect(screen).toHavePathname("/issue/i2");
  expect(screen.getByText("issue i2 BETA-2 Ship it")).toBeOnTheScreen();
  await act(() => router.back());
  expect(screen).toHavePathname("/");
  expect(router.canGoBack()).toBe(false);
});

test("a link while a quick-create draft is open asks first; Keep editing keeps the draft, in its workspace", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderApp();
  await act(() => router.push("/new-issue"));
  await fireEvent.changeText(screen.getByLabelText("Title"), "Half typed");
  await follow("/open/beta/BETA-2");
  expect(alert).toHaveBeenCalledTimes(1);
  expect(alert.mock.lastCall?.[0]).toBe("Discard this issue?");
  // Keep editing just closes the alert: the draft is back on top, and nothing switched.
  expect(screen).toHavePathname("/new-issue");
  expect(screen.getByLabelText("Title")).toHaveDisplayValue("Half typed");
  expect(mockSelect).not.toHaveBeenCalled();

  // The link again, and Discard: the switch, then the issue, with only the Inbox list under it.
  await follow("/open/beta/BETA-2");
  expect(alert).toHaveBeenCalledTimes(2);
  await act(() => (alert.mock.lastCall?.[2] as { onPress?: () => void }[])[1].onPress!());
  expect(mockSelect).toHaveBeenCalledWith("w2");
  expect(screen).toHavePathname("/issue/i2");
  await act(() => router.back());
  expect(screen).toHavePathname("/");
  expect(router.canGoBack()).toBe(false);
});

test("a link while another modal is open closes it without asking, then opens", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderApp();
  await act(() => router.push("/workspaces"));
  await follow("/open/acme/ACME-1");
  expect(alert).not.toHaveBeenCalled();
  expect(screen).toHavePathname("/issue/i1");
  await act(() => router.back());
  expect(screen).toHavePathname("/");
  expect(router.canGoBack()).toBe(false);
});

test("while the issue loads: Opening …", async () => {
  mockState.looking = true;
  await renderApp("/open/acme/ACME-1");
  expect(screen.getByText("Opening ACME-1…")).toBeOnTheScreen();
  await act(() => set({ looking: false }));
  expect(screen).toHavePathname("/issue/i1");
});

test("an older link still loading can't take over from a newer one", async () => {
  mockState.looking = true;
  await renderApp("/");
  await follow("/open/beta/BETA-2");
  await follow("/open/acme/ACME-404");
  // Both lookups finish; the older one found its issue, the newer one didn't.
  await act(() => set({ looking: false }));
  expect(screen).toHavePathname("/open/acme/ACME-404");
  expect(screen.getByText("Issue not found")).toBeOnTheScreen();
  expect(mockSelect).not.toHaveBeenCalled();
});

test("a workspace you aren't in: no access, with Open in browser; Close goes back", async () => {
  await renderApp();
  await follow("/open/gamma/GAM-3");
  expect(screen.getByText("You don't have access to this issue")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Open in browser" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://kumo.example.com/gamma/issue/GAM-3");
  expect(mockSelect).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  expect(screen).toHavePathname("/");
  expect(screen.getByText("Inbox list")).toBeOnTheScreen();
});

test("an issue that's missing or hidden: Issue not found, and the workspace stays", async () => {
  await renderApp();
  await follow("/open/beta/BETA-404");
  expect(screen.getByText("Issue not found")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Open in browser" })).toBeNull();
  expect(mockSelect).not.toHaveBeenCalled();
});

test("a cold start's error has nothing under it: Close goes to Inbox", async () => {
  await renderApp("/open/acme/ACME-404");
  expect(screen.getByText("Issue not found")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  expect(screen).toHavePathname("/");
  expect(screen.getByText("Inbox list")).toBeOnTheScreen();
});

test("a link that launches the app waits for the session, then opens", async () => {
  mockState = { ...mockState, auth: { isLoading: true, isAuthenticated: false }, workspaces: undefined };
  await renderApp("/open/beta/BETA-2");
  expect(screen.getByText("Opening BETA-2…")).toBeOnTheScreen();
  await act(() => set({ auth: signedIn }));
  expect(screen.getByText("Opening BETA-2…")).toBeOnTheScreen();
  await act(() => set({ workspaces: [acme, beta] }));
  expect(mockSelect).toHaveBeenCalledWith("w2");
  expect(screen).toHavePathname("/issue/i2");
  await act(() => router.back());
  expect(screen).toHavePathname("/");
  expect(screen.getByText("Inbox list")).toBeOnTheScreen();
});

test("signed out: sign in first, then the issue opens", async () => {
  mockState = { ...mockState, auth: { isLoading: false, isAuthenticated: false }, workspaces: undefined };
  await renderApp("/open/acme/ACME-1");
  expect(screen.getByText("sign-in form")).toBeOnTheScreen();
  await act(() => set({ auth: signedIn, workspaces: [acme, beta] }));
  expect(screen).toHavePathname("/issue/i1");
  expect(screen.getByText("issue i1 ACME-1 Fix login")).toBeOnTheScreen();
});
