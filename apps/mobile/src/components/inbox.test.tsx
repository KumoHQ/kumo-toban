import { act, render } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Alert, AppState } from "react-native";

import { relativeTime } from "@/lib/time";

import { InboxScreen, NotificationRow } from "./inbox";
import { IssueScreen } from "./issue-screen";

type Notification = Parameters<typeof NotificationRow>[0]["notification"];

// Convex by function name: mockQuery answers queries; each mutation is a jest.fn, kept per name.
const mockQuery = jest.fn();
const mockMutations: Record<string, jest.Mock> = {};
const mockMutation = (run: jest.Mock) => Object.assign(run, { withOptimisticUpdate: () => run });
jest.mock("convex/react", () => {
  const { getFunctionName } = jest.requireActual("convex/server");
  return {
    useQuery: (query: unknown, args: unknown) => mockQuery(getFunctionName(query), args),
    useMutation: (mutation: unknown) => (mockMutations[getFunctionName(mutation)] ??= mockMutation(jest.fn(async () => null))),
  };
});
// The issue screen reads the web URL; the real env needs the Convex URLs (and is ESM).
jest.mock("@/lib/server", () => ({ getServer: () => ({ webUrl: "https://kumo.example.com" }), requireServer: () => ({ webUrl: "https://kumo.example.com" }) }));
jest.mock("@/lib/active-workspace", () => ({ useActiveWorkspace: () => ({ active: { _id: "w1", name: "Acme" } }) }));
// Reanimated can't load under Jest, so a stand-in swipeable: a "swipe" button opens the row's actions.
const mockClose = jest.fn();
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => {
  const { createElement, forwardRef, useImperativeHandle } = jest.requireActual("react");
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: forwardRef(function Swipeable(
      { children, enabled, renderRightActions, onSwipeableOpen }: Record<string, any>,
      ref: unknown,
    ) {
      useImperativeHandle(ref, () => ({ close: mockClose }));
      const swipe = enabled && createElement(Pressable, { testID: "swipe", onPress: onSwipeableOpen }, renderRightActions());
      return createElement(View, null, children, swipe);
    }),
  };
});

afterEach(() => jest.clearAllMocks());

function notification(overrides: Partial<Notification> = {}) {
  return {
    _id: "n1",
    // A second of slack: a row test reads its `now` prop before this, and the clock may tick between.
    _creationTime: Date.now() - 5 * 60_000 - 1_000,
    userId: "u1",
    workspaceId: "w1",
    type: "commented",
    issueId: "i1",
    actorId: "a1",
    read: false,
    actor: { _id: "a1", name: "Omar Rao", email: "omar@example.com", avatarUrl: null },
    issueTitle: "Fix login",
    issueIdentifier: "KUMO-61",
    ...overrides,
  } as Notification;
}

/** The Inbox and the issue screen in one stack; the list query honours unreadOnly like the backend. */
async function renderInbox(rows: Notification[]) {
  mockQuery.mockImplementation((name: string, args: { unreadOnly: boolean }) =>
    name === "notifications:list" ? rows.filter((row) => !args.unreadOnly || !row.read) : undefined,
  );
  await renderRouter({ _layout: () => <Stack />, index: InboxScreen, "issue/[id]": IssueScreen });
}

test("times read now, minutes, hours, days, then a date with the year only when it isn't this one", () => {
  const now = new Date(2026, 10, 14, 12).getTime();
  const minute = 60_000;
  expect(relativeTime(now - 59_000, now)).toBe("now");
  expect(relativeTime(now - 5 * minute, now)).toBe("5m");
  expect(relativeTime(now - 60 * minute, now)).toBe("1h");
  expect(relativeTime(now - 23 * 60 * minute, now)).toBe("23h");
  expect(relativeTime(now - 6 * 24 * 60 * minute, now)).toBe("6d");
  expect(relativeTime(new Date(2026, 9, 3).getTime(), now)).not.toMatch(/2026|d$/);
  expect(relativeTime(new Date(2025, 9, 3).getTime(), now)).toMatch(/2025/);
});

test.each([
  ["commented", undefined, "Omar Rao commented"],
  ["subscribed", undefined, "Omar Rao made a change"],
  ["subscribed", { field: "status" }, "Omar Rao changed the status"],
  ["subscribed", { field: "status", handed: true }, "Omar Rao handed this to you"],
  ["mentioned", undefined, "Omar Rao mentioned you"],
  ["assigned", { roles: ["qa"] }, "Omar Rao assigned you as QA"],
  ["assigned", { roles: ["productLead"] }, "Omar Rao assigned you as Product Lead"],
  ["assigned", { roles: ["designer", "qa"] }, "Omar Rao assigned you as Designer and QA"],
  ["assigned", { roles: ["designer", "developer", "qa"] }, "Omar Rao assigned you as Designer, Developer, and QA"],
  // Rows from before Roles were recorded, and the REST API's Role-less assigneeId.
  ["assigned", undefined, "Omar Rao assigned you"],
] as const)("a %s row with %j reads “%s”", async (type, data, text) => {
  await render(<NotificationRow now={Date.now()} notification={notification({ type, data })} onOpen={jest.fn()} onMarkRead={jest.fn()} />);
  expect(screen.getByRole("button", { name: `${text}, KUMO-61 Fix login, 5m, unread` })).toBeOnTheScreen();
  // The visible line says the same.
  expect(screen.getByText(text)).toBeOnTheScreen();
});

test("swiping an unread row marks it read and closes it; a read row doesn't swipe", async () => {
  const onMarkRead = jest.fn();
  await render(<NotificationRow now={Date.now()} notification={notification()} onOpen={jest.fn()} onMarkRead={onMarkRead} />);
  expect(screen.getByText("Mark read")).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId("swipe"));
  expect(onMarkRead).toHaveBeenCalledTimes(1);
  expect(mockClose).toHaveBeenCalledTimes(1);

  await render(<NotificationRow now={Date.now()} notification={notification({ read: true })} onOpen={jest.fn()} onMarkRead={jest.fn()} />);
  expect(screen.queryByTestId("swipe")).toBeNull();
});

test("an unread row offers Mark read to screen readers; a read row doesn't", async () => {
  const onMarkRead = jest.fn();
  await render(<NotificationRow now={Date.now()} notification={notification()} onOpen={jest.fn()} onMarkRead={onMarkRead} />);
  await fireEvent(screen.getByRole("button"), "accessibilityAction", { nativeEvent: { actionName: "activate" } });
  expect(onMarkRead).not.toHaveBeenCalled();
  await fireEvent(screen.getByRole("button"), "accessibilityAction", { nativeEvent: { actionName: "markRead" } });
  expect(onMarkRead).toHaveBeenCalledTimes(1);

  await render(<NotificationRow now={Date.now()} notification={notification({ read: true, actor: null })} onOpen={jest.fn()} onMarkRead={jest.fn()} />);
  expect(screen.getByRole("button", { name: "Someone commented, KUMO-61 Fix login, 5m" }).props.accessibilityActions).toEqual([]);
});

test("what you haven't read comes first, under New; the rest under Earlier, with the comment's words", async () => {
  await renderInbox([
    notification({ _id: "n1" as never, read: true, snippet: "Looks good" }),
    notification({ _id: "n2" as never, type: "mentioned" }),
  ]);
  expect(screen.getAllByRole("header").map((header) => header.props.accessibilityLabel ?? header.props.children)).toEqual(["New, 1", "Earlier"]);
  expect(screen.getAllByRole("button", { name: /^Omar Rao/ }).map((row) => row.props.accessibilityLabel)).toEqual([
    "Omar Rao mentioned you, KUMO-61 Fix login, 5m, unread",
    "Omar Rao commented, KUMO-61 Fix login, Looks good, 5m",
  ]);
});

test("All shows every row; Unread asks for unread only and says when there are none", async () => {
  await renderInbox([notification({ read: true })]);
  expect(screen.getByRole("button", { name: "Omar Rao commented, KUMO-61 Fix login, 5m" })).toBeOnTheScreen();
  expect(mockQuery).toHaveBeenLastCalledWith("notifications:list", { workspaceId: "w1", unreadOnly: false });

  await fireEvent.press(screen.getByRole("tab", { name: "Unread" }));
  expect(mockQuery).toHaveBeenLastCalledWith("notifications:list", { workspaceId: "w1", unreadOnly: true });
  expect(screen.getByText("You're all caught up")).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("tab", { name: "All" }));
  expect(screen.queryByText("You're all caught up")).toBeNull();
});

test("an empty inbox says so", async () => {
  await renderInbox([]);
  expect(screen.getByText("You're all caught up")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Mark all read" })).toBeNull();
});

test("tapping a row opens its issue, which marks the issue's notifications read", async () => {
  await renderInbox([notification()]);
  await fireEvent.press(screen.getByRole("button", { name: "Omar Rao commented, KUMO-61 Fix login, 5m, unread" }));
  expect(screen).toHavePathname("/issue/i1");
  expect(screen.getByRole("header", { name: "Fix login" })).toBeOnTheScreen();
  expect(mockMutations["notifications:markReadForIssue"]).toHaveBeenCalledWith({ issueId: "i1" });
});

test("a comment or mention row opens the issue at its comment; other rows open at the top", async () => {
  await renderInbox([notification({ data: { commentId: "c1" } })]);
  await fireEvent.press(screen.getByRole("button", { name: "Omar Rao commented, KUMO-61 Fix login, 5m, unread" }));
  expect(screen).toHaveSearchParams({ id: "i1", identifier: "KUMO-61", title: "Fix login", commentId: "c1" });

  await renderInbox([notification({ type: "subscribed", data: { field: "status" } })]);
  await fireEvent.press(screen.getByRole("button", { name: "Omar Rao changed the status, KUMO-61 Fix login, 5m, unread" }));
  expect(screen).toHaveSearchParams({ id: "i1", identifier: "KUMO-61", title: "Fix login" });
});

test("tapping a row whose issue is gone only marks it read", async () => {
  await renderInbox([notification({ issueId: undefined, issueTitle: null, issueIdentifier: null })]);
  await fireEvent.press(screen.getByRole("button", { name: "Omar Rao commented, 5m, unread" }));
  expect(screen).toHavePathname("/");
  expect(mockMutations["notifications:markAsRead"]).toHaveBeenCalledWith({ notificationId: "n1" });
});

test("Mark all read marks the active workspace read, and says so when it can't", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderInbox([notification()]);
  await fireEvent.press(screen.getByRole("button", { name: "Mark all read" }));
  expect(mockMutations["notifications:markAllAsRead"]).toHaveBeenCalledWith({ workspaceId: "w1" });

  mockMutations["notifications:markAllAsRead"].mockRejectedValueOnce(new Error("offline"));
  await fireEvent.press(screen.getByRole("button", { name: "Mark all read" }));
  expect(alert).toHaveBeenCalledWith("Couldn't mark all as read", "Check your connection and try again.");
});

test("row times keep ageing: they refresh when the app comes back", async () => {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    listeners.push(listener as (state: string) => void);
    return { remove: jest.fn() } as never;
  });
  const start = Date.now();
  try {
    await renderInbox([notification({ _creationTime: start })]);
    expect(screen.getByText("now")).toBeOnTheScreen();
    jest.spyOn(Date, "now").mockReturnValue(start + 5 * 60_000);
    await act(() => listeners.forEach((listener) => listener("active")));
    expect(screen.getByText("5m")).toBeOnTheScreen();
  } finally {
    jest.restoreAllMocks();
  }
});
