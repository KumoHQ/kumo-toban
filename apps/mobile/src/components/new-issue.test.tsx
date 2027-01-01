import { ConvexError } from "convex/values";
import * as SecureStore from "expo-secure-store";
import { router, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import { AccessibilityInfo, Alert, BackHandler, Text } from "react-native";

import { defaultTeam, NewIssueSheet } from "./new-issue";
import { NewIssueButton } from "./tab-stack";

const mockQuery = jest.fn();
const mockMutations: Record<string, jest.Mock> = {};
const mockMutation = (run: jest.Mock) => Object.assign(run, { withOptimisticUpdate: () => run });
jest.mock("convex/react", () => {
  const { getFunctionName } = jest.requireActual("convex/server");
  return {
    useQuery: (query: unknown, args: unknown) => mockQuery(getFunctionName(query), args),
    useMutation: (mutation: unknown) => (mockMutations[getFunctionName(mutation)] ??= mockMutation(jest.fn(async () => ({ issueId: "i9", identifier: "KUMO-9" })))),
  };
});
jest.mock("@/lib/auth-client", () => ({ sessionKeys: () => ({ lastTeamKey: "kumotoban-dev_last_team" }) }));
jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return { getItem: (key: string) => store.get(key) ?? null, setItem: jest.fn((key: string, value: string) => store.set(key, value)) };
});
jest.mock("@/lib/active-workspace", () => ({ useActiveWorkspace: () => ({ active: { _id: "w1", name: "Acme" } }) }));
type MockMenuProps = { actions: { id: string; title: string; state?: string }[]; onPressAction: (event: unknown) => void; children: unknown };
/** The native menu as its trigger plus one "menuitem" per action, checked when its state is "on". */
jest.mock("@expo/ui/community/menu", () => {
  const { createElement } = jest.requireActual("react");
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    MenuView: ({ actions, onPressAction, children }: MockMenuProps) =>
      createElement(
        View,
        null,
        children,
        actions.map((action) =>
          createElement(Pressable, {
            key: action.id,
            accessibilityRole: "menuitem",
            accessibilityLabel: action.title,
            accessibilityState: { checked: action.state === "on" },
            onPress: () => onPressAction({ nativeEvent: { event: action.id } }),
          }),
        ),
      ),
  };
});

beforeEach(() => SecureStore.setItem("kumotoban-dev_last_team", ""));
afterEach(() => jest.clearAllMocks());

const teams = [
  { _id: "t1", name: "Dev" },
  { _id: "t2", name: "QA" },
  { _id: "t3", name: "Design" },
];
const projects = [
  { _id: "p1", name: "Payments" },
  { _id: "p2", name: "Onboarding" },
];

const states = [
  { _id: "s1", name: "Backlog", type: "backlog", position: 0, isDefault: false },
  { _id: "s2", name: "Todo", type: "unstarted", position: 1, isDefault: true },
  { _id: "s3", name: "Building", type: "started", position: 2, isDefault: false, role: "developer" },
];
const cycles = [
  { _id: "c13", name: "Cycle 13", status: "completed" },
  { _id: "c14", name: "Cycle 14", status: "active" },
];

/** The menu under the trigger that says `label`, one item per choice. */
const menu = (label: string) => within(screen.getByLabelText(label).parent!);

/** Inbox, Projects and My issues stacks (each with its issue screen) and the sheet. */
async function renderSheet(params: Record<string, string>, initialUrl = "/projects") {
  const reads: Record<string, unknown> = {
    "teams:list": teams,
    "projects:list": projects,
    "workflows:listByTeam": states,
    "cycles:list": cycles,
    "members:list": [
      { userId: "u1", user: { _id: "u1", name: "Omar Rao" } },
      { userId: "u2", user: { _id: "u2", name: "Ana Ruiz" } },
    ],
  };
  mockQuery.mockImplementation((name: string, args: unknown) => (args === "skip" ? undefined : reads[name]));
  const rendered = await renderRouter(
    {
      _layout: () => <Stack />,
      "(inbox)/index": () => <NewIssueButton />,
      "(inbox)/issue/[id]": () => <Text>inbox issue</Text>,
      "projects/index": () => <Text>projects</Text>,
      "projects/issue/[id]": () => <Text>projects issue</Text>,
      "my-issues/index": () => <Text>my issues</Text>,
      "my-issues/issue/[id]": () => <Text>my issue</Text>,
      "new-issue": NewIssueSheet,
    },
    { initialUrl },
  );
  if (initialUrl !== "/") await act(() => router.push({ pathname: "/new-issue", params }));
  return rendered;
}

const create = () => screen.getByRole("button", { name: "Create issue" });

test("the default Team: the project screen's, else the remembered one while visible, else the first", () => {
  expect(defaultTeam(teams, "t3", "t2")).toBe(teams[2]);
  expect(defaultTeam(teams, undefined, "t2")).toBe(teams[1]);
  // Remembered, but gone from teams.list (left, made private or deleted); and nothing remembered.
  expect(defaultTeam(teams, undefined, "gone")).toBe(teams[0]);
  expect(defaultTeam(teams, undefined, undefined)).toBe(teams[0]);
  expect(defaultTeam(teams, "gone", undefined)).toBe(teams[0]);
  expect(defaultTeam([], undefined, "t2")).toBeUndefined();
});

test("an empty or whitespace-only title can't be created; the keyboard's submit says why", async () => {
  const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
  await renderSheet({ tab: "projects" });
  expect(create()).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Title"), "   ");
  expect(create()).toBeDisabled();
  await fireEvent(screen.getByLabelText("Title"), "submitEditing");
  expect(screen.getByText("Add a title")).toBeOnTheScreen();
  // VoiceOver hears it too; accessibilityLiveRegion is Android only.
  expect(announce).toHaveBeenCalledWith("Add a title");
  expect(mockMutations["issues:create"]).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  expect(screen.queryByText("Add a title")).toBeNull();
  expect(create()).toBeEnabled();
});

test("from a project screen: its Team and project; creates a story in the Team's default state and opens it in that tab", async () => {
  const { getRouterState } = await renderSheet({ tab: "projects", teamId: "t3", projectId: "p1" });
  expect(screen.getByLabelText("Team, Design")).toBeOnTheScreen();
  expect(screen.getByLabelText("Project, Payments")).toBeOnTheScreen();
  expect(screen.getByLabelText("Priority, None")).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText("Title"), "  Fix login  ");
  await fireEvent.changeText(screen.getByLabelText("Description"), "Steps:\n1. open <app>\n\nIt crashes");
  await fireEvent.press(create());
  const args = mockMutations["issues:create"].mock.calls[0][0];
  expect(args).toEqual({
    workspaceId: "w1",
    teamId: "t3",
    title: "Fix login",
    priority: "none",
    type: "story",
    status: "Todo",
    projectId: "p1",
    description: "<p>Steps:<br>1. open &lt;app&gt;</p><p>It crashes</p>",
  });
  expect(JSON.parse(SecureStore.getItem("kumotoban-dev_last_team")!)).toEqual({ w1: "t3" });

  // The sheet is gone, and the issue is pushed where it was opened from.
  expect(screen).toHavePathname("/projects/issue/i9");
  expect(screen).toHaveSearchParams({ id: "i9", identifier: "KUMO-9", title: "Fix login" });
  expect(getRouterState()?.routes[0]?.state?.routes.map((route) => route.name)).toEqual(["projects/index", "projects/issue/[id]"]);
});

test("elsewhere: the last Team created in; no project or description unless set; picks from the menus", async () => {
  SecureStore.setItem("kumotoban-dev_last_team", JSON.stringify({ w1: "t2", w2: "t3" }));
  await renderSheet({ tab: "my-issues" }, "/my-issues");
  expect(screen.getByLabelText("Team, QA")).toBeOnTheScreen();
  expect(screen.getByLabelText("Project, None")).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("menuitem", { name: "High" }));
  await fireEvent.press(screen.getByRole("menuitem", { name: "Dev" }));
  await fireEvent.press(screen.getByRole("menuitem", { name: "Onboarding" }));
  await fireEvent.press(menu("Project, Onboarding").getByRole("menuitem", { name: "None" }));
  // Each menu checks what's picked.
  const picked = (label: string) =>
    menu(label).getAllByRole("menuitem").filter((item) => item.props.accessibilityState.checked).map((item) => item.props.accessibilityLabel);
  expect([picked("Team, Dev"), picked("Priority, High"), picked("Project, None")]).toEqual([["Dev"], ["High"], ["None"]]);
  expect(screen.getByLabelText("Team, Dev")).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText("Title"), "Crash on save");
  await fireEvent.press(create());
  const args = mockMutations["issues:create"].mock.calls[0][0];
  expect(args).toMatchObject({ teamId: "t1", priority: "high", type: "story" });
  expect(args.projectId).toBeUndefined();
  expect(args.description).toBeUndefined();
  // Other workspaces keep theirs.
  expect(JSON.parse(SecureStore.getItem("kumotoban-dev_last_team")!)).toEqual({ w1: "t1", w2: "t3" });
  expect(screen).toHavePathname("/my-issues/issue/i9");
});

test("the state, cycle, due date and crew it is created with", async () => {
  await renderSheet({ tab: "projects" });
  // A finished cycle isn't offered. A Role no state needs says so.
  expect(menu("Cycle, None").queryByRole("menuitem", { name: "Cycle 13" })).toBeNull();
  expect(screen.getByLabelText("Design: not needed")).toBeOnTheScreen();

  await fireEvent.press(menu("Status, Todo").getByRole("menuitem", { name: "Building" }));
  await fireEvent.press(menu("Cycle, None").getByRole("menuitem", { name: "Cycle 14" }));
  await fireEvent.press(menu("Due date, None").getByRole("menuitem", { name: "Today" }));
  await fireEvent.press(menu("Dev: nobody").getByRole("menuitem", { name: "Ana Ruiz" }));
  await fireEvent.press(menu("QA: not needed").getByRole("menuitem", { name: "Omar Rao" }));
  expect(screen.getByLabelText("Dev: Ana Ruiz")).toBeOnTheScreen();
  // Nobody again.
  await fireEvent.press(menu("QA: Omar Rao").getByRole("menuitem", { name: "Nobody" }));

  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  await fireEvent.press(create());
  expect(mockMutations["issues:create"].mock.calls[0][0]).toEqual({
    workspaceId: "w1",
    teamId: "t1",
    title: "Fix login",
    priority: "none",
    type: "story",
    status: "Building",
    cycleId: "c14",
    dueDate: new Date().setHours(0, 0, 0, 0),
    developerId: "u2",
  });
});

test("another Team's state isn't sent along when the Team changes", async () => {
  await renderSheet({ tab: "projects" });
  await fireEvent.press(menu("Status, Todo").getByRole("menuitem", { name: "Building" }));
  mockQuery.mockImplementation((name: string) =>
    name === "workflows:listByTeam" ? [{ _id: "q1", name: "Testing", type: "started", position: 0, isDefault: true }] : name === "teams:list" ? teams : [],
  );
  await fireEvent.press(menu("Team, Dev").getByRole("menuitem", { name: "QA" }));
  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  await fireEvent.press(create());
  expect(mockMutations["issues:create"].mock.calls[0][0]).toMatchObject({ teamId: "t2", status: "Testing" });
});

test("the + opens the sheet with only the tab when it isn't a project screen; the issue opens in Inbox", async () => {
  await renderSheet({}, "/");
  await fireEvent.press(screen.getByRole("button", { name: "New issue" }));
  expect(screen).toHavePathname("/new-issue");
  expect(screen).toHaveSearchParams({ tab: "(inbox)" });

  await fireEvent.changeText(screen.getByLabelText("Title"), "Typo");
  await fireEvent(screen.getByLabelText("Title"), "submitEditing");
  expect(screen).toHavePathname("/issue/i9");
});

test("a refused create keeps the form and shows the server's reason", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderSheet({ tab: "projects" });
  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  mockMutations["issues:create"].mockRejectedValueOnce(new ConvexError("Insufficient permissions"));
  await fireEvent.press(create());
  expect(alert).toHaveBeenCalledWith("Couldn't create the issue", "Insufficient permissions");
  expect(screen).toHavePathname("/new-issue");
  expect(screen.getByLabelText("Title")).toHaveDisplayValue("Fix login");
  expect(create()).toBeEnabled();
  expect(SecureStore.getItem("kumotoban-dev_last_team")).toBe("");
});

test("Done and Create in the same frame create once", async () => {
  await renderSheet({ tab: "projects" });
  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  // Both from one render, before the sending state disables anything.
  const { onSubmitEditing } = screen.getByLabelText("Title").props;
  await act(async () => {
    onSubmitEditing();
    onSubmitEditing();
  });
  expect(mockMutations["issues:create"]).toHaveBeenCalledTimes(1);
  expect(screen).toHavePathname("/projects/issue/i9");
});

test("while creating, Close and Android back can't close the sheet; then the issue opens", async () => {
  await renderSheet({ tab: "projects" });
  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  // Spied only now, so the navigator's own back listener isn't in it.
  const addListener = jest.spyOn(BackHandler, "addEventListener");
  let finish = (_: unknown) => {};
  mockMutations["issues:create"].mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  // Not awaiting the create, which stays pending.
  const { onSubmitEditing } = screen.getByLabelText("Title").props;
  await act(async () => void onSubmitEditing());
  expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
  expect(create()).toBeDisabled();
  expect(addListener).toHaveBeenCalledTimes(1);
  const [event, onBack] = addListener.mock.calls[0]!;
  expect(event).toBe("hardwareBackPress");
  expect(onBack({} as never)).toBe(true);
  // Nothing can be edited either: create already has the values, so later edits would be dropped.
  expect(screen.getByLabelText("Title").props.editable).toBe(false);
  expect(screen.getByLabelText("Description").props.editable).toBe(false);

  await act(async () => finish({ issueId: "i9", identifier: "KUMO-9" }));
  expect(screen).toHavePathname("/projects/issue/i9");
});

test("the issue still opens, with no error, when the phone can't remember the Team", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderSheet({ tab: "projects" });
  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  jest.mocked(SecureStore.setItem).mockImplementationOnce(() => {
    throw new Error("keychain unavailable");
  });
  await fireEvent.press(create());
  expect(mockMutations["issues:create"]).toHaveBeenCalledTimes(1);
  expect(alert).not.toHaveBeenCalled();
  expect(screen).toHavePathname("/projects/issue/i9");
});

test.each(["{oops", "null", '"t2"', '["t2"]'])("a stored %s, not a JSON map, falls back to the first Team", async (stored) => {
  SecureStore.setItem("kumotoban-dev_last_team", stored);
  await renderSheet({ tab: "projects" });
  expect(screen.getByLabelText("Team, Dev")).toBeOnTheScreen();
  // Creating replaces it with a good map.
  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  await fireEvent.press(create());
  expect(JSON.parse(SecureStore.getItem("kumotoban-dev_last_team")!)).toEqual({ w1: "t1" });
});


/** The "Discard this issue?" alert's buttons, from the latest call. */
function discardPrompt(alert: jest.SpyInstance) {
  const [title, message, buttons] = alert.mock.lastCall!;
  expect([title, message]).toEqual(["Discard this issue?", undefined]);
  return buttons as { text: string; style: string; onPress?: () => void }[];
}

test("with nothing typed, or only spaces, Close closes the sheet without asking", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderSheet({ tab: "projects" });
  await fireEvent.changeText(screen.getByLabelText("Title"), "   ");
  await fireEvent.changeText(screen.getByLabelText("Description"), "\n");
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  expect(alert).not.toHaveBeenCalled();
  expect(screen).toHavePathname("/projects");
});

test.each(["Title", "Description"])("with a %s typed, Close asks first: Keep editing keeps it, Discard closes", async (field) => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderSheet({ tab: "projects" });
  await fireEvent.changeText(screen.getByLabelText(field), "Fix login");
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  const [keep, discard] = discardPrompt(alert);
  expect([keep.text, keep.style, discard.text, discard.style]).toEqual(["Keep editing", "cancel", "Discard", "destructive"]);
  // Keep editing is the alert just closing.
  expect(keep.onPress).toBeUndefined();
  expect(screen).toHavePathname("/new-issue");
  expect(screen.getByLabelText(field)).toHaveDisplayValue("Fix login");

  // Close still works after keeping, and Discard closes.
  await fireEvent.press(screen.getByRole("button", { name: "Close" }));
  expect(alert).toHaveBeenCalledTimes(2);
  await act(() => discardPrompt(alert)[1].onPress!());
  expect(screen).toHavePathname("/projects");
  expect(mockMutations["issues:create"]).not.toHaveBeenCalled();
});

test("Android back or a swipe asks the same", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderSheet({ tab: "projects" });
  await fireEvent.changeText(screen.getByLabelText("Title"), "Fix login");
  await act(() => router.back());
  expect(screen).toHavePathname("/new-issue");
  await act(() => discardPrompt(alert)[1].onPress!());
  expect(screen).toHavePathname("/projects");
});
