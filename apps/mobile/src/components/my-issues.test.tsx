import { render } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { palettes } from "@/lib/colors";
import { isOverdue, shortDate } from "@/lib/time";

import { IssueRow } from "./issue-row";
import { IssueScreen } from "./issue-screen";
import { groupIssues, MyIssuesScreen } from "./my-issues";

type Issue = Parameters<typeof groupIssues>[0][number];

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

afterEach(() => jest.clearAllMocks());

const ana = { _id: "ana", name: "Ana Ruiz" };
const omar = { _id: "omar", name: "Omar Rao" };
const people = new Map([ana, omar].map((person) => [person._id, person]));

/** An issue Ana develops, not started, unless `overrides` says otherwise. */
function issue(overrides: Record<string, unknown> = {}) {
  return {
    _id: "i1",
    identifier: "KUMO-1",
    title: "Fix login",
    status: "Todo",
    statusType: "unstarted",
    priority: "none",
    teamId: "t1",
    developerId: "ana",
    ...overrides,
  } as unknown as Issue;
}

async function renderMyIssues(rows: Issue[] | undefined, cycles: { name: string; endDate: number; status: string }[] = []) {
  const answers: Record<string, unknown> = {
    "issues:listMine": rows,
    "cycles:list": cycles,
    "auth:getCurrentUser": ana,
    "members:list": [ana, omar].map((user) => ({ userId: user._id, user })),
  };
  mockQuery.mockImplementation((name: string) => answers[name]);
  await renderRouter(
    { _layout: () => <Stack />, "my-issues/index": MyIssuesScreen, "my-issues/issue/[id]": IssueScreen },
    { initialUrl: "/my-issues" },
  );
}

const headers = () => screen.getAllByRole("header").map((header) => header.props.accessibilityLabel ?? header.props.children);

test("groups by whose turn it is, each by priority with the backend's order breaking ties; finished last", () => {
  const building = { status: "Building", statusType: "started", statusRole: "developer" };
  const rows = [
    issue({ _id: "a", ...building, priority: "low" }),
    issue({ _id: "b", ...building, priority: "none" }),
    issue({ _id: "c", ...building, priority: "urgent" }),
    issue({ _id: "d", ...building, priority: "low" }),
    // Being designed by Omar; Ana builds it next.
    issue({ _id: "e", status: "Designing", statusType: "started", statusRole: "designer", designerId: "omar" }),
    // With Omar for testing, after Ana built it.
    issue({ _id: "f", status: "Testing", statusType: "started", statusRole: "qa", qaId: "omar" }),
    // Not started, and in a state the Team no longer has.
    issue({ _id: "g", priority: "low" }),
    issue({ _id: "h", statusType: null, priority: "high" }),
    issue({ _id: "i", statusType: "cancelled", priority: "urgent" }),
    issue({ _id: "j", statusType: "completed" }),
  ];
  expect(groupIssues(rows, "ana").map(({ label, issues }) => [label, issues.map((i) => i._id)])).toEqual([
    ["With you now", ["c", "a", "d", "b"]],
    ["Coming to you", ["e"]],
    ["Passed on", ["f"]],
    ["With nobody", ["h", "g"]],
    // Completed before cancelled.
    ["Finished", ["j", "i"]],
  ]);
});

test("an issue is overdue from the day after its due day", () => {
  const now = new Date(2026, 10, 14, 15).getTime();
  expect(isOverdue(new Date(2026, 10, 14).getTime(), now)).toBe(false);
  expect(isOverdue(new Date(2026, 10, 14).getTime(), new Date(2026, 10, 14, 23, 59).getTime())).toBe(false);
  expect(isOverdue(new Date(2026, 10, 13).getTime(), now)).toBe(true);
  expect(isOverdue(new Date(2025, 0, 1).getTime(), now)).toBe(true);
  expect(isOverdue(new Date(2026, 10, 15).getTime(), now)).toBe(false);
  expect(isOverdue(undefined, now)).toBe(false);
});

test("a row shows the priority, due date and comments, and says the state and who has it now", async () => {
  const now = new Date(2026, 10, 14, 15).getTime();
  const dueDate = new Date(2026, 10, 20).getTime();
  const due = shortDate(dueDate, now);
  const row = issue({
    identifier: "KUMO-84",
    title: "My issues",
    status: "In Internal Testing",
    statusType: "started",
    statusRole: "qa",
    qaId: "omar",
    priority: "high",
    dueDate,
    commentCount: 2,
  });
  await render(<IssueRow issue={row} people={people} now={now} onOpen={jest.fn()} />);
  expect(
    screen.getByRole("button", { name: `KUMO-84 My issues, In Internal Testing, High priority, Omar Rao has it now, due ${due}, 2 comments` }),
  ).toBeOnTheScreen();
  expect(screen.getByText(due)).toHaveStyle({ color: palettes.light.text });
});

test("someone who left the workspace still has it, without a name; an issue nobody has says nothing", async () => {
  const testing = { status: "Testing", statusType: "started", statusRole: "qa" };
  await render(<IssueRow issue={issue({ ...testing, qaId: "gone" })} people={people} now={Date.now()} onOpen={jest.fn()} />);
  expect(screen.getByRole("button", { name: "KUMO-1 Fix login, Testing, No priority, Someone has it now" })).toBeOnTheScreen();
  await render(<IssueRow issue={issue(testing)} people={people} now={Date.now()} onOpen={jest.fn()} />);
  expect(screen.getByRole("button", { name: "KUMO-1 Fix login, Testing, No priority" })).toBeOnTheScreen();
});

test("an overdue date is red and said aloud, while the issue is open; today's is neither", async () => {
  const now = new Date(2026, 10, 14, 15).getTime();
  const dueDate = new Date(2026, 10, 10).getTime();
  const due = shortDate(dueDate, now);
  await render(<IssueRow issue={issue({ dueDate })} people={people} now={now} onOpen={jest.fn()} />);
  expect(screen.getByText(due)).toHaveStyle({ color: palettes.light.red });
  expect(screen.getByRole("button", { name: `KUMO-1 Fix login, Todo, No priority, due ${due}, overdue` })).toBeOnTheScreen();

  await render(<IssueRow issue={issue({ dueDate: new Date(2026, 10, 14).getTime() })} people={people} now={now} onOpen={jest.fn()} />);
  expect(screen.getByText("Today")).toHaveStyle({ color: palettes.light.text });
  expect(screen.getByRole("button", { name: "KUMO-1 Fix login, Todo, No priority, due Today" })).toBeOnTheScreen();

  // A finished issue isn't overdue.
  await render(<IssueRow issue={issue({ dueDate, status: "Done", statusType: "completed" })} people={people} now={now} onOpen={jest.fn()} />);
  expect(screen.getByText(due)).toHaveStyle({ color: palettes.light.text });
  expect(screen.getByRole("button", { name: `KUMO-1 Fix login, Done, No priority, due ${due}` })).toBeOnTheScreen();
});

test("your move comes first; Finished is closed until you open it", async () => {
  await renderMyIssues([
    issue({ _id: "i1", identifier: "KUMO-2", title: "Write tests" }),
    issue({ _id: "i2", identifier: "KUMO-3", title: "Check build", status: "Building", statusType: "started", statusRole: "developer" }),
    issue({ _id: "i3", identifier: "KUMO-4", title: "Old work", status: "Shipped", statusType: "completed" }),
  ]);
  expect(mockQuery).toHaveBeenCalledWith("issues:listMine", { workspaceId: "w1" });
  expect(headers()).toEqual(["With you now, 1, Your move", "With nobody, 1, Not started, or nobody is picked for this stage"]);
  expect(screen.getByRole("button", { name: "KUMO-3 Check build, Building, No priority, Ana Ruiz has it now" })).toBeOnTheScreen();
  expect(screen.queryByText("Old work")).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "Finished, 1", expanded: false }));
  expect(screen.getByText("Old work")).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("button", { name: "Finished, 1", expanded: true }));
  expect(screen.queryByText("Old work")).toBeNull();
});

test("the days ahead say what is due, what is late and which Cycle ends; with nothing on them they aren't drawn", async () => {
  const now = Date.now();
  const today = new Date(now).getDate();
  await renderMyIssues(
    [
      issue({ _id: "i1", dueDate: now }),
      issue({ _id: "i2", dueDate: now - 3 * 86_400_000 }),
      issue({ _id: "i3", dueDate: now - 3 * 86_400_000, statusType: "completed" }),
    ],
    [
      { name: "Cycle 14", endDate: now, status: "active" },
      { name: "Cycle 13", endDate: now, status: "completed" },
    ],
  );
  expect(screen.getByLabelText(`Today ${today}, 1 due, 1 overdue, Cycle 14 ends`)).toBeOnTheScreen();

  await renderMyIssues([issue()]);
  expect(screen.queryByLabelText(/^Today/)).toBeNull();
});

test("says when nothing has your name on it, but not while loading", async () => {
  await renderMyIssues(undefined);
  expect(screen.queryByText("Nothing with your name on it")).toBeNull();
  await renderMyIssues([]);
  expect(screen.getByText("Nothing with your name on it")).toBeOnTheScreen();
});

test("tapping a row opens its issue in this tab, which marks the issue's notifications read", async () => {
  await renderMyIssues([issue()]);
  await fireEvent.press(screen.getByRole("button", { name: "KUMO-1 Fix login, Todo, No priority" }));
  expect(screen).toHavePathname("/my-issues/issue/i1");
  expect(screen.getByRole("header", { name: "Fix login" })).toBeOnTheScreen();
  expect(mockMutations["notifications:markReadForIssue"]).toHaveBeenCalledWith({ issueId: "i1" });
});
