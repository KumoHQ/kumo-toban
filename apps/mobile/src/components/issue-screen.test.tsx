import { ConvexError } from "convex/values";
import { router, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen, within } from "expo-router/testing-library";
import * as WebBrowser from "expo-web-browser";
import { AccessibilityInfo, Alert, type AlertButton, ScrollView, View } from "react-native";

import { dueDateChoices } from "@/lib/time";

import type { Issue } from "./issue/handoffs";
import { RichTextProvider } from "./issue/rich-text";
import { StatusSheet } from "./issue/status-sheet";
import { IssueScreen } from "./issue-screen";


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
jest.mock("@/lib/server", () => ({ getServer: () => ({ webUrl: "https://kumo.example.com" }), requireServer: () => ({ webUrl: "https://kumo.example.com" }) }));
jest.mock("@/lib/active-workspace", () => ({
  useActiveWorkspace: () => ({ workspaces: [{ _id: "w1", slug: "acme" }], active: { _id: "w1", slug: "acme" } }),
}));
jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({})) }));
jest.mock("expo-image", () => ({ Image: () => null }));
type MockMenuProps = {
  ref: unknown;
  actions: { id: string; title: string; state?: string }[];
  onPressAction: (event: unknown) => void;
  children: unknown;
};
/** What `MenuView`'s ref opens: TalkBack's way in. */
const mockShowMenu = jest.fn();
/** The native menu as its trigger plus one "menuitem" per action, checked when its state is "on". */
jest.mock("@expo/ui/community/menu", () => {
  const { createElement, useImperativeHandle } = jest.requireActual("react");
  const { Pressable, View } = jest.requireActual("react-native");
  return {
    MenuView: ({ ref, actions, onPressAction, children }: MockMenuProps) => {
      useImperativeHandle(ref, () => ({ show: mockShowMenu }));
      return createElement(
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
      );
    },
  };
});

afterEach(() => jest.clearAllMocks());

const person = (_id: string, name: string) => ({ _id, name, email: `${_id}@example.com`, avatarUrl: null });
const issue = {
  _id: "i1",
  identifier: "KUMO-61",
  title: "Fix login",
  status: "In Review",
  statusType: "started",
  statusColor: "#f5a623",
  priority: "high",
  dueDate: new Date(2030, 0, 5).getTime(),
  teamId: "t1",
  teamName: "Mobile",
  workspaceId: "w1",
  description: '<p>Ask <span data-type="mention" data-id="u2" data-label="Omar Rao">@Omar Rao</span></p><table><tr><td>x</td></tr></table>',
  type: "bug",
  project: { _id: "p1", name: "Payments" },
  cycle: null,
  parent: { _id: "i0", identifier: "KUMO-60", title: "Login epic" },
  _creationTime: Date.now(),
  statusRole: "developer",
  productLeadId: "u1",
  developerId: "u2",
  roles: { productLead: person("u1", "Asha"), designer: null, developer: person("u2", "Omar Rao"), qa: null },
  subIssues: [],
  canEdit: false,
} as unknown as Issue;
const editable = { ...issue, canEdit: true };
const states = [
  { _id: "s1", name: "Todo", type: "unstarted", position: 0, isDefault: true },
  { _id: "s2", name: "In Review", type: "started", position: 1, role: "developer" },
  { _id: "s3", name: "Testing", type: "started", position: 2, role: "qa" },
  { _id: "s4", name: "Done", type: "completed", position: 3 },
];
const checklist = {
  _id: "c1",
  name: "Acceptance",
  items: [{ id: "a", text: "Logs in", completed: true }, { id: "b", text: "Logs out", completed: false }],
};

const comment = (_id: string, minutesAgo: number, body: string, author = person("u2", "Omar Rao")) =>
  ({
  _id,
  _creationTime: Date.now() - minutesAgo * 60_000,
  body,
  authorId: author._id,
  author,
});
/** One line of the issue's history, two hours old unless `overrides` says otherwise. */
const activity = (_id: string, overrides: Record<string, unknown>) => ({
  _id,
  _creationTime: Date.now() - 2 * 3_600_000,
  type: "updated",
  actor: person("u1", "Asha"),
  ...overrides,
});
/** The menu under the trigger that says `label`, and what it offers. */
const menu = (label: string) => within(screen.getByLabelText(label).parent!);
const offered = (label: string) => menu(label).getAllByRole("menuitem").map((item) => item.props.accessibilityLabel);

/** The issue screen in a tab's stack, reading `reads` by query name. */
async function renderIssue(reads: Record<string, unknown> = {}, initialUrl = "/my-issues/issue/i1?identifier=KUMO-61&title=Fix%20login") {
  const all: Record<string, unknown> = {
    "issues:getForPhone": issue,
    "checklists:listByIssue": [],
    "attachments:listByIssue": [],
    "issueRelations:listForPhone": [],
    "issueSubscriptions:isFollowing": false,
    "comments:listByIssue": [],
    "activities:listHistory": [],
    "workflows:listByTeam": states,
    "workflows:listByTeams": [{ teamId: "t1", states }],
    "teams:list": [{ _id: "t1", name: "Mobile" }],
    "members:list": [],
    ...reads,
  };
  mockQuery.mockImplementation((name: string, args: unknown) => (args === "skip" ? undefined : all[name]));
  await renderRouter(
    {
      _layout: () => (
        <RichTextProvider>
          <Stack />
        </RichTextProvider>
      ),
      "my-issues/issue/[id]": IssueScreen,
      status: StatusSheet,
      role: () => null,
      move: () => null,
      "due-date": () => null,
    },
    { initialUrl },
  );
}

test("says who has it, who had it and who is next, with the fields that are set, read-only", async () => {
  await renderIssue();
  expect(screen.getByRole("header", { name: "Fix login" })).toBeOnTheScreen();
  for (const label of [
    "Mobile, KUMO-61",
    "Lead: Asha. Not yet",
    "Design: Nobody. Not yet",
    "Dev: Omar Rao. Has it, day 1",
    "QA: Nobody. Next",
    "Status, In Review",
    "Priority, High",
    "Due date, Jan 5, 2030",
    "Project, Payments",
    "Type, Bug",
  ]) {
    expect(screen.getByLabelText(label)).toBeOnTheScreen();
  }
  // Nothing to say about an empty field, or a type every issue starts with.
  await renderIssue({ "issues:getForPhone": { ...issue, priority: "none", dueDate: undefined, project: null, type: "story" } });
  for (const field of [/^Priority/, /^Due date/, /^Project/, /^Cycle/, /^Type/]) expect(screen.queryByLabelText(field)).toBeNull();
  expect(mockMutations["notifications:markReadForIssue"]).toHaveBeenCalledWith({ issueId: "i1" });
});

test("without edit rights (canEdit false) there are no menus, pickers, hand-on, Move to Team or ticks", async () => {
  await renderIssue({ "checklists:listByIssue": [checklist] });
  expect(screen.queryAllByHintText(/^Changes /)).toEqual([]);
  expect(screen.queryByRole("button", { name: /^(Status|Dev)/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /^(Hand|Move) to/ })).toBeNull();
  expect(offered("More")).toEqual(["Open on web"]);
  expect(mockQuery).toHaveBeenCalledWith("workflows:listByTeam", "skip");
  const box = screen.getByRole("checkbox", { name: "Logs out" });
  expect(box).toBeDisabled();
  await fireEvent.press(box);
  expect(mockMutations["checklists:toggleItem"]).not.toHaveBeenCalled();
});

test("editors change the priority, due date, project and cycle through menus, empty ones too", async () => {
  await renderIssue({
    "issues:getForPhone": editable,
    "projects:list": [{ _id: "p1", name: "Payments" }, { _id: "p2", name: "Onboarding" }],
    "cycles:list": [{ _id: "c13", name: "Cycle 13", status: "completed" }, { _id: "c14", name: "Cycle 14", status: "active" }],
  });
  const due = "Due date, Jan 5, 2030";
  expect(screen.getByRole("button", { name: due }).props.accessibilityHint).toBe("Changes Due date");
  expect(offered("Priority, High")).toEqual(["Urgent", "High", "Medium", "Low", "No priority"]);
  expect(offered(due)).toEqual(["Today", "Tomorrow", "Next Monday", "In a week", "Pick a date…", "Remove"]);
  // A finished Cycle isn't offered.
  expect(offered("Cycle, None")).toEqual(["None", "Cycle 14"]);
  // The current one is checked.
  const checked = menu("Priority, High").getAllByRole("menuitem").filter((item) => item.props.accessibilityState.checked);
  expect(checked.map((item) => item.props.accessibilityLabel)).toEqual(["High"]);

  const pick = (label: string, name: string) => fireEvent.press(menu(label).getByRole("menuitem", { name }));
  const update = () => mockMutations["issues:update"];
  await pick("Priority, High", "Urgent");
  expect(update()).toHaveBeenLastCalledWith({ issueId: "i1", priority: "urgent" });
  // Picking what's already set sends nothing.
  await pick("Priority, High", "High");
  expect(update()).toHaveBeenCalledTimes(1);
  await pick(due, "Tomorrow");
  expect(update()).toHaveBeenLastCalledWith({ issueId: "i1", dueDate: dueDateChoices(Date.now())[1].time });
  await pick(due, "Remove");
  expect(update()).toHaveBeenLastCalledWith({ issueId: "i1", dueDate: null });
  await pick("Project, Payments", "None");
  expect(update()).toHaveBeenLastCalledWith({ issueId: "i1", projectId: null });
  await pick("Cycle, None", "Cycle 14");
  expect(update()).toHaveBeenLastCalledWith({ issueId: "i1", cycleId: "c14" });
  await pick(due, "Pick a date…");
  expect(screen).toHavePathname("/due-date");
  expect(screen).toHaveSearchParams({ issueId: "i1" });
});

test("Status opens the Team's states with who gets the issue in each; picking one moves it and offers Undo", async () => {
  await renderIssue({ "issues:getForPhone": editable });
  await fireEvent.press(screen.getByRole("button", { name: "Status, In Review" }));
  expect(screen).toHavePathname("/status");
  const rows = screen.getAllByRole("button").map((row) => row.props.accessibilityLabel);
  // Nobody is picked for QA, so the lead gets it there.
  expect(rows).toEqual(["Close", "Todo", "In Review, Omar has it", "Testing, Asha gets it", "Done"]);
  expect(screen.getByRole("button", { name: "In Review, Omar has it" })).toBeSelected();

  await fireEvent.press(screen.getByRole("button", { name: "Todo" }));
  expect(screen).toHavePathname("/my-issues/issue/i1");
  expect(mockMutations["issues:update"]).toHaveBeenLastCalledWith({ issueId: "i1", status: "Todo" });
  expect(screen.getByText("Moved to Todo")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Undo" }));
  expect(mockMutations["issues:update"]).toHaveBeenLastCalledWith({ issueId: "i1", status: "In Review" });
  expect(screen.queryByText("Moved to Todo")).toBeNull();
});

test("the yellow button hands it to whoever is next, says who has it now, and goes away in a few seconds", async () => {
  await renderIssue({ "issues:getForPhone": editable });
  await fireEvent.press(screen.getByRole("button", { name: "Hand to QA" }));
  expect(mockMutations["issues:update"]).toHaveBeenLastCalledWith({ issueId: "i1", status: "Testing" });
  expect(screen.getByText("Asha has it now")).toBeOnTheScreen();
  await wait(6_000);
  expect(screen.queryByText("Asha has it now")).toBeNull();

  // The last Role moves it to the state that finishes it; a finished issue goes nowhere.
  await renderIssue({ "issues:getForPhone": { ...editable, status: "Testing", statusRole: "qa" } });
  expect(screen.getByRole("button", { name: "Move to Done" })).toBeOnTheScreen();
  await renderIssue({ "issues:getForPhone": { ...editable, status: "Done", statusType: "completed", statusRole: undefined } });
  expect(screen.queryByRole("button", { name: /^(Hand|Move) to/ })).toBeNull();
});

test("a refused hand-on says why and claims nothing", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderIssue({ "issues:getForPhone": editable });
  mockMutations["issues:update"].mockRejectedValueOnce(new ConvexError("Add a reviewer first"));
  await fireEvent.press(screen.getByRole("button", { name: "Hand to QA" }));
  expect(alert).toHaveBeenCalledWith("Couldn't change the status", "Add a reviewer first");
  expect(screen.queryByText("Asha has it now")).toBeNull();
});

test("a screen reader's activate opens a menu; other actions don't", async () => {
  await renderIssue({ "issues:getForPhone": editable });
  const priority = screen.getByRole("button", { name: "Priority, High" });
  await fireEvent(priority, "accessibilityAction", { nativeEvent: { actionName: "magicTap" } });
  expect(mockShowMenu).not.toHaveBeenCalled();
  await fireEvent(priority, "accessibilityAction", { nativeEvent: { actionName: "activate" } });
  expect(mockShowMenu).toHaveBeenCalledTimes(1);
});

test("Remove only shows when a due date is set", async () => {
  await renderIssue({ "issues:getForPhone": { ...editable, dueDate: undefined } });
  expect(screen.getByRole("menuitem", { name: "Today" })).toBeOnTheScreen();
  expect(screen.queryByRole("menuitem", { name: "Remove" })).toBeNull();
});

test("editors open a Role's picker and Move to Team", async () => {
  await renderIssue({ "issues:getForPhone": editable });
  const designer = screen.getByRole("button", { name: "Design: Nobody. Not yet" });
  expect(designer.props.accessibilityHint).toBe("Changes who does it");
  await fireEvent.press(designer);
  expect(screen).toHavePathname("/role");
  expect(screen).toHaveSearchParams({ issueId: "i1", role: "designer" });
  await act(() => router.back());
  await fireEvent.press(menu("More").getByRole("menuitem", { name: "Move to Team…" }));
  expect(screen).toHavePathname("/move");
  expect(screen).toHaveSearchParams({ issueId: "i1" });
});

test("More opens it on the web", async () => {
  await renderIssue();
  await fireEvent.press(menu("More").getByRole("menuitem", { name: "Open on web" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://kumo.example.com/acme/issue/KUMO-61");
});

test("once the title has scrolled away the header says who has it", async () => {
  await renderIssue();
  expect(screen.queryByText("With Omar, day 1")).toBeNull();
  await scrolled(400);
  expect(screen.getByText("With Omar, day 1")).toBeOnTheScreen();
  await scrolled(0);
  expect(screen.queryByText("With Omar, day 1")).toBeNull();

  await renderIssue({ "auth:getCurrentUser": { _id: "u2" } });
  await scrolled(400);
  expect(screen.getByText("With you, day 1")).toBeOnTheScreen();
  // Nobody has a finished one.
  await renderIssue({ "issues:getForPhone": { ...issue, status: "Done", statusType: "completed", statusRole: undefined } });
  await scrolled(400);
  expect(screen.getAllByText("Done").length).toBe(2);
});

test("a refused change shows the server's reason; other failures say to retry", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderIssue({ "issues:getForPhone": editable });
  const update = mockMutations["issues:update"];
  update.mockRejectedValueOnce(new ConvexError("You can only edit issues you created or are assigned to"));
  await fireEvent.press(screen.getByRole("menuitem", { name: "Urgent" }));
  expect(alert).toHaveBeenCalledWith("Couldn't change the priority", "You can only edit issues you created or are assigned to");

  update.mockRejectedValueOnce(new Error("[CONVEX M(issues:update)] Server Error"));
  await fireEvent.press(screen.getByRole("menuitem", { name: "Today" }));
  expect(alert).toHaveBeenLastCalledWith("Couldn't change the due date", "Check your connection and try again.");
});

test("editors tick and untick checklist items, and hear why when they can't", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderIssue({ "issues:getForPhone": editable, "checklists:listByIssue": [checklist] });
  await fireEvent.press(screen.getByRole("checkbox", { name: "Logs out" }));
  expect(mockMutations["checklists:toggleItem"]).toHaveBeenLastCalledWith({ checklistId: "c1", itemId: "b", completed: true });
  mockMutations["checklists:toggleItem"].mockRejectedValueOnce(new ConvexError("Checklist item not found"));
  await fireEvent.press(screen.getByRole("checkbox", { name: "Logs in" }));
  expect(mockMutations["checklists:toggleItem"]).toHaveBeenLastCalledWith({ checklistId: "c1", itemId: "a", completed: false });
  expect(alert).toHaveBeenCalledWith("Couldn't untick the item", "Checklist item not found");
});

test("an overdue date says so; a done issue's doesn't", async () => {
  const dueDate = new Date(2020, 0, 5).getTime();
  await renderIssue({ "issues:getForPhone": { ...issue, dueDate } });
  expect(screen.getByLabelText("Due date, Jan 5, 2020, overdue")).toBeOnTheScreen();
  await renderIssue({ "issues:getForPhone": { ...issue, dueDate, statusType: "completed" } });
  expect(screen.getByLabelText("Due date, Jan 5, 2020")).toBeOnTheScreen();
});

test("the parent opens in the same stack", async () => {
  await renderIssue();
  await fireEvent.press(screen.getByRole("button", { name: "Parent, KUMO-60 Login epic" }));
  expect(screen).toHavePathname("/my-issues/issue/i0");
  expect(screen).toHaveSearchParams({ id: "i0", identifier: "KUMO-60", title: "Login epic" });
  await act(() => router.back());
  expect(screen).toHavePathname("/my-issues/issue/i1");
  // Coming back marks again: notifications may have arrived while the parent was open.
  const marks = mockMutations["notifications:markReadForIssue"].mock.calls.map(([args]) => args.issueId);
  expect(marks).toEqual(["i1", "i0", "i1"]);
});

test("the description renders with its mention and the table's web link to this issue", async () => {
  await renderIssue();
  expect(screen.getByRole("link", { name: "@Omar Rao" })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("link", { name: "Open table on web" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://kumo.example.com/acme/issue/KUMO-61");
});

test("sections show checklists with counts, attachments, sub-issues and relations; empty ones are hidden", async () => {
  await renderIssue();
  for (const title of ["Attachments", "Sub-issues", "Blocked by", "Blocks", "Related", "Duplicate"]) {
    expect(screen.queryByRole("header", { name: new RegExp(`^${title}`) })).toBeNull();
  }

  await renderIssue({
    "checklists:listByIssue": [
      { _id: "c1", name: "Acceptance", items: [{ id: "a", text: "Logs in", completed: true }, { id: "b", text: "Logs out", completed: false }] },
    ],
    "attachments:listByIssue": [
      { _id: "f1", type: "file", name: "spec.pdf", url: "https://files.example/spec.pdf" },
      { _id: "f2", type: "file", name: "gone.pdf" },
    ],
    "issueRelations:listForPhone": [
      { _id: "r1", type: "blocks", relatedIssue: { _id: "i9", identifier: "KUMO-9", title: "Ship" } },
    ],
    "members:list": [{ userId: "u2", user: person("u2", "Omar Rao") }],
    "issues:getForPhone": {
      ...issue,
      subIssues: [
        { _id: "i2", identifier: "KUMO-62", title: "Child", status: "In Review", statusType: "started", statusRole: "developer", developerId: "u2", priority: "none", teamId: "t1" },
        { _id: "i3", identifier: "KUMO-63", title: "Done child", status: "Done", statusType: "completed", priority: "none", teamId: "t1" },
      ],
    },
  });
  expect(screen.getByRole("header", { name: "Acceptance, 1 of 2" })).toBeOnTheScreen();
  expect(screen.getByRole("checkbox", { name: "Logs in" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Logs out" })).not.toBeChecked();
  await fireEvent.press(screen.getByRole("link", { name: "spec.pdf" }));
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith("https://files.example/spec.pdf");
  expect(screen.queryByText("gone.pdf")).toBeNull();
  expect(screen.getByRole("header", { name: "Sub-issues, 1 of 2" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "KUMO-62 Child, In Review, Omar Rao has it now" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "KUMO-63 Done child, Done" })).toBeOnTheScreen();
  expect(screen.getByRole("header", { name: "Attachments, 1" })).toBeOnTheScreen();
  expect(screen.getByRole("header", { name: "Blocks, 1" })).toBeOnTheScreen();
  expect(screen.queryByRole("header", { name: "Related" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "KUMO-9 Ship" }));
  expect(screen).toHavePathname("/my-issues/issue/i9");
});

test("comments run oldest first, each with its author and time, with the hand-offs between them", async () => {
  await renderIssue({
    "comments:listByIssue": [comment("c2", 5, "<p>Second</p>"), comment("c1", 180, "<p>First</p>")],
    "activities:listHistory": [
      activity("a1", { type: "created", _creationTime: Date.now() - 5 * 3_600_000 }),
      activity("a2", { field: "status", oldValue: "Todo", newValue: "In Review" }),
      activity("a3", { field: "priority", oldValue: "low", newValue: "high" }),
    ],
  });
  const lines = screen.getAllByText(/^(First|Second)$|this/).map((node) => within(node).queryByText("Asha") ? "hand-off" : node.props.children);
  expect(lines).toEqual(["First", "hand-off", "Second"]);
  expect(screen.getByText("Asha handed this to Omar Rao (In Review) 2h")).toBeOnTheScreen();
  expect(screen.getByLabelText("Omar Rao, 3h")).toBeOnTheScreen();

  await renderIssue();
  expect(screen.getByText("No comments yet")).toBeOnTheScreen();
});

test("the comment box shows only for people who may comment", async () => {
  const box = () => screen.queryByPlaceholderText("Write a comment");
  await renderIssue();
  expect(box()).toBeNull();
  await renderIssue({ "issues:getForPhone": { ...issue, canComment: false } });
  expect(box()).toBeNull();

  await renderIssue({ "issues:getForPhone": { ...editable, canComment: true } });
  // Writing takes the room of the button that hands the issue on.
  expect(screen.getByRole("button", { name: "Hand to QA" })).toBeOnTheScreen();
  await fireEvent(box()!, "focus");
  expect(screen.queryByRole("button", { name: "Hand to QA" })).toBeNull();
  // History keeps the unsent draft.
  await fireEvent.changeText(box()!, "Half-written");
  await fireEvent.press(screen.getByRole("tab", { name: "History" }));
  expect(box()).toHaveDisplayValue("Half-written");

  // Sent from there: back to the comments, scrolled to the new one at the bottom, and again once that has laid out.
  await fireEvent.changeText(box()!, "Looks good");
  await fireEvent.press(screen.getByRole("button", { name: "Send comment" }));
  expect(mockMutations["comments:create"]).toHaveBeenCalledWith({ issueId: "i1", body: "<p>Looks good</p>" });
  expect(screen.getByRole("tab", { name: "Comments" })).toBeSelected();
  expect(scrollViewMock.scrollToEnd).toHaveBeenCalledTimes(1);
  await grow(4000);
  await grow(4100);
  expect(scrollViewMock.scrollToEnd).toHaveBeenCalledTimes(2);
});

test("long-pressing your own comment deletes it after a confirmation; others' do nothing", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderIssue({
    "issues:getForPhone": { ...issue, canComment: true },
    "auth:getCurrentUser": { _id: "u1" },
    "comments:listByIssue": [comment("c1", 120, "<p>Mine</p>", person("u1", "Asha")), comment("c2", 60, "<p>Theirs</p>")],
  });
  await fireEvent(screen.getByTestId("comment-c2"), "longPress");
  expect(screen.getByLabelText("Omar Rao, 1h").props.accessibilityActions).toBeUndefined();
  expect(alert).not.toHaveBeenCalled();

  await fireEvent(screen.getByTestId("comment-c1"), "longPress");
  const [title, message, buttons] = alert.mock.lastCall as [string, string, AlertButton[]];
  expect([title, message]).toEqual(["Delete comment?", "This can't be undone."]);
  expect(buttons.map(({ text, style }) => [text, style])).toEqual([["Cancel", "cancel"], ["Delete", "destructive"]]);
  expect(mockMutations["comments:remove"]).not.toHaveBeenCalled();
  await act(async () => buttons[1].onPress!());
  expect(mockMutations["comments:remove"]).toHaveBeenCalledWith({ commentId: "c1" });

  // Screen readers get it as an action on the comment's author line.
  const meta = screen.getByLabelText("Asha, 2h");
  expect(meta.props.accessibilityActions).toEqual([{ name: "delete", label: "Delete comment" }]);
  mockMutations["comments:remove"].mockRejectedValueOnce(new ConvexError("Comment not found"));
  await fireEvent(meta, "accessibilityAction", { nativeEvent: { actionName: "delete" } });
  await act(async () => (alert.mock.lastCall![2] as AlertButton[])[1].onPress!());
  expect(alert).toHaveBeenLastCalledWith("Couldn't delete the comment", "Comment not found");
});

test("History lists every change as a sentence", async () => {
  await renderIssue({
    "activities:listHistory": [
      activity("a1", { type: "created" }),
      activity("a2", { field: "status", oldValue: "Todo", newValue: "In Review" }),
      activity("a3", { field: "description", oldValue: "<p>a</p>", newValue: "<p>b</p>" }),
      activity("a4", { field: "priority", oldValue: "low", newValue: "high" }),
      activity("a5", { type: "commented" }),
    ],
  });
  await fireEvent.press(screen.getByRole("tab", { name: "History" }));
  expect(screen.getAllByText(/^Asha .* 2h$/).length).toBe(4);
  for (const line of ["created this issue", "handed this to Omar Rao (In Review)", "changed the description", "changed the priority from Low to High"]) {
    expect(screen.getByText(`Asha ${line} 2h`)).toBeOnTheScreen();
  }
});

/** The ScrollView and View mocks' methods, shared by every instance. */
const scrollViewMock = (ScrollView as unknown as { prototype: { scrollTo: jest.Mock; scrollToEnd: jest.Mock; getInnerViewRef: jest.Mock } })
  .prototype;
const scrollTo = scrollViewMock.scrollTo;
const measureLayout = (View as unknown as { prototype: { measureLayout: jest.Mock } }).prototype.measureLayout;
const content = { scrollContent: true };
/** Where the landed comment's top is in the scroll content right now, as measureLayout reports it. */
let commentTop = 0;
beforeEach(() => {
  scrollViewMock.getInnerViewRef.mockReturnValue(content);
  measureLayout.mockImplementation((_relativeTo: unknown, onSuccess: (...frame: number[]) => void) => onSuccess(0, commentTop, 320, 100));
});

const layout = (testID: string) =>
  fireEvent(screen.getByTestId(testID), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 100 } } });
const grow = (height: number) => fireEvent(screen.getByTestId("issue"), "contentSizeChange", 360, height);
/** The page really moving: what onScroll reports after a scroll that took. */
const scrolled = (y: number) => fireEvent.scroll(screen.getByTestId("issue"), { nativeEvent: { contentOffset: { x: 0, y }, contentInset: { top: 0 } } });
/** renderRouter runs on Jest's fake timers: let the landing loop tick. */
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const atComment = (id: string) => `/my-issues/issue/i1?identifier=KUMO-61&title=Fix%20login&commentId=${id}`;
const threeComments = { "comments:listByIssue": [comment("c1", 120, "<p>First</p>"), comment("c2", 60, "<p>Landed</p>"), comment("c3", 5, "<p>Last</p>")] };

test("a scroll that doesn't take is retried on the next tick, with no layout or size event", async () => {
  commentTop = 940;
  await renderIssue(threeComments, atComment("c2"));
  await layout("comment-c2");
  expect(measureLayout).toHaveBeenLastCalledWith(content, expect.any(Function));
  expect(scrollTo).toHaveBeenCalledTimes(1);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 932, animated: false });
  expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledTimes(1);
  expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledWith(expect.anything(), "focus");

  // The page still reports the top: the scroll was clamped or measured mid-layout.
  await wait(100);
  expect(scrollTo).toHaveBeenCalledTimes(2);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 932, animated: false });
  // Sections load above it and only move it: the next tick follows.
  commentTop = 1340;
  await wait(100);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 1332, animated: false });
  expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledTimes(1);
});

test("once the offset has held for half a second the loop stops", async () => {
  commentTop = 940;
  await renderIssue(threeComments, atComment("c2"));
  await layout("comment-c2");
  await scrolled(932);
  scrollTo.mockClear();
  await wait(400);
  expect(scrollTo).not.toHaveBeenCalled();
  // A short slip while it's still checking is corrected.
  await scrolled(700);
  await wait(100);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 932, animated: false });
  await scrolled(932);
  await wait(600);
  measureLayout.mockClear();
  scrollTo.mockClear();
  await scrolled(0);
  await wait(1_000);
  expect(measureLayout).not.toHaveBeenCalled();
  expect(scrollTo).not.toHaveBeenCalled();
});

test("events still re-measure at once: a content-size change follows the comment", async () => {
  commentTop = 940;
  await renderIssue(threeComments, atComment("c2"));
  await layout("comment-c2");
  commentTop = 1390;
  await grow(4400);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 1382, animated: false });
});

test("a drag stops the loop and the events", async () => {
  commentTop = 940;
  await renderIssue(threeComments, atComment("c2"));
  await layout("comment-c2");
  scrollTo.mockClear();
  await fireEvent(screen.getByTestId("issue"), "scrollBeginDrag");
  commentTop = 1500;
  await wait(1_000);
  await grow(5000);
  await layout("comment-c2");
  expect(scrollTo).not.toHaveBeenCalled();
});

test("it gives up 6 seconds after it began, and History stops it too", async () => {
  commentTop = 900;
  await renderIssue({ "comments:listByIssue": [comment("c1", 60, "<p>Landed</p>")] }, atComment("c1"));
  await layout("comment-c1");
  // The offset never sticks, so it keeps trying until the window closes.
  await wait(5_900);
  expect(scrollTo.mock.calls.length).toBeGreaterThan(50);
  await wait(200);
  scrollTo.mockClear();
  measureLayout.mockClear();
  await wait(2_000);
  await grow(3000);
  expect(scrollTo).not.toHaveBeenCalled();
  expect(measureLayout).not.toHaveBeenCalled();

  await renderIssue({ "comments:listByIssue": [comment("c1", 60, "<p>Landed</p>")] }, atComment("c1"));
  await layout("comment-c1");
  await fireEvent.press(screen.getByRole("tab", { name: "History" }));
  await fireEvent.press(screen.getByRole("tab", { name: "Comments" }));
  scrollTo.mockClear();
  await wait(500);
  await grow(3000);
  await layout("comment-c1");
  expect(scrollTo).not.toHaveBeenCalled();
});

test("opened at the top, nothing measures or scrolls", async () => {
  await renderIssue({ "comments:listByIssue": [comment("c1", 60, "<p>Only</p>")] });
  await layout("comment-c1");
  await grow(3000);
  await wait(1_000);
  expect(measureLayout).not.toHaveBeenCalled();
  expect(scrollTo).not.toHaveBeenCalled();
  expect(AccessibilityInfo.sendAccessibilityEvent).not.toHaveBeenCalled();
});

test("Follow and Following call the mutations, and say when they can't", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderIssue();
  const button = screen.getByRole("switch", { name: "Follow" });
  expect(button).not.toBeChecked();
  await fireEvent.press(button);
  expect(mockMutations["issueSubscriptions:follow"]).toHaveBeenCalledWith({ issueId: "i1" });

  await renderIssue({ "issueSubscriptions:isFollowing": true });
  expect(screen.getByRole("switch", { name: "Follow" })).toBeChecked();
  mockMutations["issueSubscriptions:unfollow"].mockRejectedValueOnce(new Error("offline"));
  await fireEvent.press(screen.getByRole("switch", { name: "Follow" }));
  expect(mockMutations["issueSubscriptions:unfollow"]).toHaveBeenCalledWith({ issueId: "i1" });
  expect(alert).toHaveBeenCalledWith("Couldn't unfollow", "Check your connection and try again.");
});

test("while loading it shows the title it was opened with; a missing or hidden issue says so", async () => {
  await renderIssue({ "issues:getForPhone": undefined });
  expect(screen.getByRole("header", { name: "Fix login" })).toBeOnTheScreen();
  expect(screen.queryByLabelText(/^Status/)).toBeNull();
  // The workspace-only reads wait for the visibility check.
  expect(mockQuery).toHaveBeenCalledWith("checklists:listByIssue", "skip");

  await renderIssue({ "issues:getForPhone": null });
  expect(screen.getByText("Issue not found")).toBeOnTheScreen();
  expect(screen.queryByRole("header", { name: "Fix login" })).toBeNull();
});

test("someone who can no longer comment (a viewer now) can't delete their old comments", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderIssue({
    "issues:getForPhone": { ...issue, canComment: false },
    "auth:getCurrentUser": { _id: "u1" },
    "comments:listByIssue": [comment("c1", 120, "<p>Mine</p>", person("u1", "Asha"))],
  });
  await fireEvent(screen.getByTestId("comment-c1"), "longPress");
  expect(alert).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Asha, 2h").props.accessibilityActions).toBeUndefined();
  alert.mockRestore();
});
