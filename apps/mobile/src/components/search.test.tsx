import { type Href, router } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Platform, Text } from "react-native";

import { IssueScreen } from "./issue-screen";
import { SearchScreen } from "./search";
import { TabStack } from "./tab-stack";

// Convex by function name: mockQuery answers the live queries ("skip" reads nothing), and
// mockLookup the one-off ones, which by default answer the same.
const mockQuery = jest.fn();
const mockLookup = jest.fn();
jest.mock("convex/react", () => {
  const { getFunctionName } = jest.requireActual("convex/server");
  return {
    useQuery: (query: unknown, args: unknown) => (args === "skip" ? undefined : mockQuery(getFunctionName(query), args)),
    useMutation: () => jest.fn(async () => null),
    useConvex: () => ({ query: (query: unknown, args: unknown) => mockLookup(getFunctionName(query), args) }),
  };
});
// The issue screen reads the web URL; the real env needs the Convex URLs (and is ESM).
jest.mock("@/lib/server", () => ({ getServer: () => ({ webUrl: "https://kumo.example.com" }), requireServer: () => ({ webUrl: "https://kumo.example.com" }) }));
// The active workspace as a tiny store, so a test can switch it.
jest.mock("@/lib/active-workspace", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  let active = { _id: "w1", name: "Acme" };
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
// The search bar's native commands: the test renderer has no native view to send them to.
// react-native-screens 4.30 builds SearchBar on this internal module; check the path when upgrading.
const mockBlur = jest.fn();
jest.mock("react-native-screens/lib/commonjs/fabric/SearchBarNativeComponent", () => ({
  __esModule: true,
  ...jest.requireActual("react-native-screens/lib/commonjs/fabric/SearchBarNativeComponent"),
  Commands: { blur: () => mockBlur() },
}));

beforeEach(() => {
  jest.useFakeTimers();
  mockSwitchTo({ _id: "w1", name: "Acme" });
});
afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

const hint = "Search titles, or type an identifier to go to it.";
const row = (id: string, identifier: string, title: string) => ({
  _id: id,
  identifier,
  title,
  status: "Todo",
  priority: "none",
  type: "story",
  teamId: "t1",
  teamName: "Dev",
});
type Row = ReturnType<typeof row>;

/** The Search tab, answering searchIssues with `issues` (unless still `loading`) and findByIdentifier with `goTo`. */
async function renderSearch({ issues = [] as Row[], goTo = null as Row | null, loading = false } = {}) {
  mockQuery.mockImplementation((name: string) =>
    name === "search:searchIssues" ? (loading ? undefined : issues) : name === "issues:findByIdentifier" ? goTo : undefined,
  );
  mockLookup.mockImplementation(async (name: string, args: unknown) => mockQuery(name, args));
  await renderRouter(
    {
      "search/_layout": () => <TabStack title="Search" />,
      "search/index": SearchScreen,
      "search/issue/[id]": IssueScreen,
      inbox: () => <Text>Inbox</Text>,
    },
    { initialUrl: "/search" },
  );
}

/** The header's native search bar (iOS). */
const searchBar = () => screen.root!.queryAll((node) => node.type === "RNSSearchBar")[0];

async function type(text: string, wait = 250) {
  await fireEvent(searchBar(), "changeText", { nativeEvent: { text } });
  await act(async () => jest.advanceTimersByTime(wait));
}

const go = (text: string) => fireEvent(searchBar(), "searchButtonPress", { nativeEvent: { text } });

/** A Go whose lookup waits for `resolve`: typed and sent before the debounce, so it can't reuse the Go-to row's read. */
async function slowGo(text: string) {
  let resolve!: (issue: Row | null) => void;
  mockLookup.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
  await fireEvent(searchBar(), "changeText", { nativeEvent: { text } });
  await go(text);
  return (issue: Row | null) => act(async () => resolve(issue));
}

const searched = () => mockQuery.mock.calls.filter(([name]) => name === "search:searchIssues").map(([, args]) => args);

test("on iOS the field is the header's search bar; a blank one shows the hint and searches nothing", async () => {
  await renderSearch();
  expect(searchBar().props.placeholder).toBe("Search issues");
  expect(screen.queryByLabelText("Search issues")).toBeNull();
  expect(screen.getByText(hint)).toBeOnTheScreen();

  await type("   ");
  expect(screen.getByText(hint)).toBeOnTheScreen();
  expect(searched()).toEqual([]);
});

test("searches once typing pauses for 250 ms, and a cleared field stops at once", async () => {
  await renderSearch();
  await type("lo", 100);
  await type(" login ", 249);
  expect(searched()).toEqual([]);

  await act(async () => jest.advanceTimersByTime(1));
  expect(searched()).toEqual([{ workspaceId: "w1", query: "login", limit: 25 }]);
  expect(mockQuery).not.toHaveBeenCalledWith("issues:findByIdentifier", expect.anything());

  mockQuery.mockClear();
  await type("", 0);
  expect(screen.getByText(hint)).toBeOnTheScreen();
  expect(searched()).toEqual([]);
});

test("while searching, a spinner says Loading", async () => {
  await renderSearch({ loading: true });
  await type("login");
  expect(screen.getByLabelText("Loading")).toBeOnTheScreen();
});

test("results are rows in the server's order; tapping one hides the keyboard and opens it at the top", async () => {
  await renderSearch({ issues: [row("i2", "KUMO-2", "Login page"), row("i1", "KUMO-1", "Fix login")] });
  await type("login");
  expect(screen.getAllByRole("button", { name: /^KUMO-\d/ }).map((button) => button.props.accessibilityLabel)).toEqual([
    "KUMO-2 Login page, Todo, No priority",
    "KUMO-1 Fix login, Todo, No priority",
  ]);

  await fireEvent.press(screen.getByRole("button", { name: "KUMO-1 Fix login, Todo, No priority" }));
  expect(screen).toHavePathname("/search/issue/i1");
  expect(mockBlur).toHaveBeenCalledTimes(1);
  // No commentId: it opens at the top.
  expect(screen).toHaveSearchParams({ id: "i1", identifier: "KUMO-1", title: "Fix login" });
  expect(screen.getByRole("header", { name: "Fix login" })).toBeOnTheScreen();
});

test("says when nothing matches, politely to a screen reader", async () => {
  await renderSearch();
  await type("zebra");
  expect(screen.getByText('No issues match "zebra"').props.accessibilityLiveRegion).toBe("polite");
});

test("a typed identifier's issue comes first as Go to, once, and tapping it opens it", async () => {
  const issue = row("i54", "KUMO-54", "Search tab");
  await renderSearch({ issues: [issue, row("i7", "KUMO-7", "Search filters")], goTo: issue });
  await type(" kumo-54");
  expect(mockQuery).toHaveBeenCalledWith("issues:findByIdentifier", { workspaceId: "w1", identifier: "KUMO-54" });
  expect(screen.getByText("Go to KUMO-54")).toBeOnTheScreen();
  expect(screen.getAllByRole("button", { name: /^(Go to )?KUMO-\d/ }).map((button) => button.props.accessibilityLabel)).toEqual([
    "Go to KUMO-54, Search tab",
    "KUMO-7 Search filters, Todo, No priority",
  ]);

  await fireEvent.press(screen.getByRole("button", { name: "Go to KUMO-54, Search tab" }));
  expect(screen).toHavePathname("/search/issue/i54");
  expect(screen).toHaveSearchParams({ id: "i54", identifier: "KUMO-54", title: "Search tab" });
});

test("the Go-to row alone isn't an empty search", async () => {
  await renderSearch({ goTo: row("i54", "KUMO-54", "Search tab") });
  await type("KUMO-54");
  expect(screen.getByRole("button", { name: "Go to KUMO-54, Search tab" })).toBeOnTheScreen();
  expect(screen.queryByText(/^No issues match/)).toBeNull();
});

test("an identifier with no visible issue: no Go-to row, the title results stay, and Go stays put", async () => {
  await renderSearch({ issues: [row("i1", "KUMO-1", "About KUMO-999")] });
  await type("KUMO-999");
  expect(screen.queryByText(/^Go to/)).toBeNull();
  expect(screen.getByRole("button", { name: "KUMO-1 About KUMO-999, Todo, No priority" })).toBeOnTheScreen();

  await go("KUMO-999");
  expect(screen).toHavePathname("/search");
});

test("Go before the debounce looks the identifier up and opens it", async () => {
  await renderSearch({ goTo: row("i54", "KUMO-54", "Search tab") });
  await fireEvent(searchBar(), "changeText", { nativeEvent: { text: "kumo-54" } });
  await go("kumo-54");
  expect(mockLookup).toHaveBeenCalledWith("issues:findByIdentifier", { workspaceId: "w1", identifier: "KUMO-54" });
  expect(screen).toHavePathname("/search/issue/i54");
  expect(mockBlur).toHaveBeenCalledTimes(1);
  expect(screen).toHaveSearchParams({ id: "i54", identifier: "KUMO-54", title: "Search tab" });
});

test("Go after the debounce reuses the Go-to row's issue", async () => {
  await renderSearch({ goTo: row("i54", "KUMO-54", "Search tab") });
  await type("kumo-54");
  await go("kumo-54");
  expect(mockLookup).not.toHaveBeenCalled();
  expect(screen).toHavePathname("/search/issue/i54");
});

test("Go on a title search does nothing", async () => {
  await renderSearch({ issues: [row("i1", "KUMO-1", "Fix login")] });
  await type("login");
  await go("login");
  expect(screen).toHavePathname("/search");
  expect(mockLookup).not.toHaveBeenCalled();
});

test("a slow Go doesn't open its issue once you've left the screen", async () => {
  await renderSearch();
  const resolve = await slowGo("KUMO-54");
  await act(async () => router.push("/inbox" as Href));
  await resolve(row("i54", "KUMO-54", "Search tab"));
  expect(screen).toHavePathname("/inbox");
});

test("a slow Go doesn't open its issue after you left and came back before it finished", async () => {
  await renderSearch();
  const resolve = await slowGo("KUMO-54");
  // Away and back on the same screen instance (a push in its own stack), not a remount.
  await act(async () => router.push({ pathname: "/search/issue/[id]", params: { id: "i1", identifier: "KUMO-1", title: "Other" } }));
  await act(async () => router.back());
  expect(screen).toHavePathname("/search");
  await resolve(row("i54", "KUMO-54", "Search tab"));
  expect(screen).toHavePathname("/search");
});

test("a slow Go doesn't open its issue once the query has changed", async () => {
  await renderSearch();
  const resolve = await slowGo("KUMO-54");
  await fireEvent(searchBar(), "changeText", { nativeEvent: { text: "KUMO-5" } });
  await resolve(row("i54", "KUMO-54", "Search tab"));
  expect(screen).toHavePathname("/search");
});

test("a slow Go doesn't open the old workspace's issue after a switch", async () => {
  await renderSearch();
  const resolve = await slowGo("KUMO-54");
  await act(async () => mockSwitchTo({ _id: "w2", name: "Other" }));
  await resolve(row("i54", "KUMO-54", "Search tab"));
  expect(screen).toHavePathname("/search");
});

test("double Go, Go then a tap on the Go-to row, or a double tap opens the issue once", async () => {
  /** One push: one back returns to Search. */
  async function expectOnePush() {
    expect(screen).toHavePathname("/search/issue/i54");
    await act(async () => router.back());
    expect(screen).toHavePathname("/search");
  }
  await renderSearch({ goTo: row("i54", "KUMO-54", "Search tab") });
  await fireEvent(searchBar(), "changeText", { nativeEvent: { text: "KUMO-54" } });
  await act(async () => {
    searchBar().props.onSearchButtonPress({ nativeEvent: { text: "KUMO-54" } });
    searchBar().props.onSearchButtonPress({ nativeEvent: { text: "KUMO-54" } });
  });
  expect(mockLookup).toHaveBeenCalledTimes(2);
  await expectOnePush();

  await type("KUMO-54");
  const goTo = screen.getByRole("button", { name: "Go to KUMO-54, Search tab" });
  await go("KUMO-54");
  await fireEvent.press(goTo);
  await expectOnePush();

  await fireEvent.press(goTo);
  await fireEvent.press(goTo);
  await expectOnePush();
});

test("on Android a field above the list replaces the header search bar, which would cover the avatar and +", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await renderSearch({ issues: [row("i1", "KUMO-1", "Fix login")], goTo: row("i54", "KUMO-54", "Search tab") });
  expect(searchBar()).toBeUndefined();
  expect(screen.getByRole("button", { name: "Switch workspace or sign out (Acme)" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "New issue" })).toBeOnTheScreen();
  const field = screen.getByLabelText("Search issues");
  expect(field.props.placeholder).toBe("Search issues");
  expect(field.props.returnKeyType).toBe("go");
  expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();

  await fireEvent.changeText(field, "login");
  await act(async () => jest.advanceTimersByTime(250));
  expect(searched()).toEqual([{ workspaceId: "w1", query: "login", limit: 25 }]);
  expect(screen.getByRole("button", { name: "KUMO-1 Fix login, Todo, No priority" })).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByLabelText("Search issues").props.value).toBe("");
  expect(screen.getByText(hint)).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText("Search issues"), "kumo-54");
  await fireEvent(screen.getByLabelText("Search issues"), "submitEditing", { nativeEvent: { text: "kumo-54" } });
  expect(screen).toHavePathname("/search/issue/i54");
});
