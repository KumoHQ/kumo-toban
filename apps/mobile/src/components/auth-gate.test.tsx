import { router, Slot } from "expo-router";
import { act, renderRouter, screen } from "expo-router/testing-library";
import { Text } from "react-native";

import { AuthGate } from "./auth-gate";

jest.mock("@/lib/server", () => ({ canChooseServer: false }));

let mockAuth = { isLoading: false, isAuthenticated: false };
let mockWorkspaces: { _id: string }[] | undefined;
let mockCounts: object | undefined;
jest.mock("convex/react", () => ({ useConvexAuth: () => mockAuth, useQuery: () => mockCounts }));
jest.mock("@/lib/active-workspace", () => ({ useActiveWorkspace: () => ({ workspaces: mockWorkspaces }) }));
// Its drawing needs Reanimated, which can't load under Jest. It ends when told to.
let mockSplash: { ready: boolean; signedIn: boolean; onDone: () => void } | undefined;
jest.mock("@/components/splash", () => ({
  Splash: (props: NonNullable<typeof mockSplash>) => {
    mockSplash = props;
    return null;
  },
}));

beforeEach(() => {
  mockSplash = undefined;
  mockCounts = {};
});

async function renderGate() {
  await renderRouter({
    _layout: AuthGate,
    "sign-in": () => <Text>sign-in</Text>,
    "no-workspace": () => <Text>no-workspace</Text>,
    "(tabs)/_layout": () => <Slot />,
    "(tabs)/index": () => <Text>inbox</Text>,
    workspaces: () => null,
  });
}

const signedIn = { isLoading: false, isAuthenticated: true };
test.each([
  ["signed out: sign-in", { isLoading: false, isAuthenticated: false }, undefined, "/sign-in"],
  ["signed in, workspaces still loading: sign-in stays", signedIn, undefined, "/sign-in"],
  ["signed in without a workspace: the no-workspace screen", signedIn, [], "/no-workspace"],
  ["signed in with a workspace: the tabs, on Inbox", signedIn, [{ _id: "a" }], "/"],
])("%s", async (_, auth, workspaces, pathname) => {
  mockAuth = auth;
  mockWorkspaces = workspaces;
  await renderGate();
  expect(screen).toHavePathname(pathname);
});

test.each([
  ["the session is loading", { isLoading: true, isAuthenticated: false }, undefined, { ready: false, signedIn: false }],
  ["the workspaces are loading", signedIn, undefined, { ready: false, signedIn: false }],
  ["signed out", { isLoading: false, isAuthenticated: false }, undefined, { ready: true, signedIn: false }],
  ["signed in", signedIn, [{ _id: "a" }], { ready: true, signedIn: true }],
])("the splash while %s", async (_, auth, workspaces, props) => {
  mockAuth = auth;
  mockWorkspaces = workspaces;
  await renderGate();
  expect(mockSplash).toMatchObject(props);
});

test("the tabs wait for the unread counts, so the Inbox badge is there from the start", async () => {
  mockAuth = signedIn;
  mockWorkspaces = [{ _id: "a" }];
  mockCounts = undefined;
  await renderGate();
  expect(screen).toHavePathname("/sign-in");
  expect(mockSplash).toMatchObject({ ready: false });
});

test("the splash goes away once it is done, and doesn't come back", async () => {
  mockAuth = signedIn;
  mockWorkspaces = [{ _id: "a" }];
  await renderGate();
  const { onDone } = mockSplash!;
  mockSplash = undefined;
  await act(async () => onDone());
  expect(mockSplash).toBeUndefined();
  await act(async () => router.push("/workspaces"));
  expect(mockSplash).toBeUndefined();
});
