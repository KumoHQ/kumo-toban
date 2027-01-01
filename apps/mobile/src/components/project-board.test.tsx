import { router, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Text } from "react-native";

import { shortDate } from "@/lib/time";

import { IssueScreen } from "./issue-screen";
import { groupBoard, ProjectBoardScreen } from "./project-board";

type Board = Parameters<typeof groupBoard>[0];
type State = Board["states"][number];
type Issue = Board["issues"][number];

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

const state = (teamId: string, name: string, type: State["type"], position: number) =>
  ({ _id: `${teamId}-${name}`, teamId, name, type, position, color: "#123456" }) as unknown as State;
const issue = (_id: string, teamId: string, status: string, statusType: Issue["statusType"]) =>
  ({ _id, identifier: _id.toUpperCase(), title: `Title ${_id}`, status, statusType, statusColor: null, priority: "none", teamId }) as unknown as Issue;

/** QA has fewer issues than Dev but more open ones, so getBoard opens on QA. */
const teams = [
  { _id: "qa", name: "QA", openCount: 2 },
  { _id: "dev", name: "Dev", openCount: 1 },
];
const boards = {
  qa: {
    stats: { total: 7, completed: 3, inProgress: 1 },
    teams,
    selectedTeamId: "qa",
    states: [state("qa", "Todo", "unstarted", 0), state("qa", "Testing", "started", 1), state("qa", "Review", "started", 2), state("qa", "Passed", "completed", 3)],
    issues: [issue("qa-1", "qa", "Testing", "started"), issue("qa-2", "qa", "Todo", "unstarted"), issue("qa-3", "qa", "Passed", "completed")],
  },
  dev: {
    stats: { total: 7, completed: 3, inProgress: 1 },
    teams,
    selectedTeamId: "dev",
    states: [state("dev", "Todo", "unstarted", 0), state("dev", "Done", "completed", 1), state("dev", "Dropped", "cancelled", 2)],
    issues: [issue("dev-1", "dev", "Done", "completed"), issue("dev-2", "dev", "Todo", "unstarted"), issue("dev-3", "dev", "Done", "completed"), issue("dev-4", "dev", "Dropped", "cancelled")],
  },
};
const targetDate = new Date(2030, 0, 5).getTime();
const project = { _id: "p1", name: "Payments", color: "#5e6ad2", status: "in_progress", targetDate, lead: { _id: "u1", name: "Asha", avatarUrl: null } };

async function renderBoard(board: (args: { teamId?: string }) => unknown = (args) => boards[(args.teamId ?? "qa") as "qa" | "dev"]) {
  mockQuery.mockImplementation((name: string, args: "skip" | { teamId?: string }) => {
    if (args === "skip") return undefined;
    if (name === "projects:list") return [project];
    if (name === "projects:getBoard") return board(args);
  });
  await renderRouter(
    {
      _layout: () => <Stack />,
      "projects/[id]": ProjectBoardScreen,
      "projects/issue/[id]": IssueScreen,
      "new-issue": () => <Text>New issue sheet</Text>,
    },
    { initialUrl: "/projects/p1" },
  );
}

/** The name in the native header (iOS). */
const title = () => screen.root!.queryAll((node) => node.type === "RNSScreenStackHeaderConfig")[0].props.title;
const headers = () => screen.getAllByRole("header").map((header) => header.props.accessibilityLabel ?? header.props.children);

test("the Team's states in workflow order, empty ones hidden; an unknown state name goes before the done ones", () => {
  const groups = groupBoard({
    states: boards.qa.states,
    issues: [...boards.qa.issues, issue("qa-4", "qa", "Legacy", null), issue("qa-5", "qa", "Todo", "unstarted")],
  });
  expect(groups.map(({ name, issues }) => [name, issues.map((i) => i._id)])).toEqual([
    ["Todo", ["qa-2", "qa-5"]],
    ["Testing", ["qa-1"]],
    ["Legacy", ["qa-4"]],
    ["Passed", ["qa-3"]],
  ]);
});

test("the header shows the status, lead, target date and progress", async () => {
  await renderBoard();
  expect(title()).toBe("Payments");
  expect(screen.getByText("In progress")).toBeOnTheScreen();
  expect(screen.getByText("Asha")).toBeOnTheScreen();
  expect(screen.getByText(`Due ${shortDate(targetDate, Date.now())}`)).toBeOnTheScreen();
  // Three done, one in progress, three left.
  expect(screen.getByLabelText("3 of 7 done, 1 in progress")).toBeOnTheScreen();
  expect(screen.getByText("3 to do")).toBeOnTheScreen();
});

test("opens on getBoard's Team with chips counting open issues; a chip switches Team", async () => {
  await renderBoard();
  expect(mockQuery).toHaveBeenCalledWith("projects:getBoard", { projectId: "p1" });
  expect(screen.getByRole("button", { name: "QA, 2 open", selected: true })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Dev, 1 open", selected: false })).toBeOnTheScreen();
  // Review is empty, so hidden; open states are headers, the done one a collapsed button.
  expect(headers()).toEqual(["Todo, 1", "Testing, 1"]);
  expect(screen.getByRole("button", { name: "Passed, 1", expanded: false })).toBeOnTheScreen();
  // Rows show the state as its mark and say it aloud.
  expect(screen.getByRole("button", { name: "QA-2 Title qa-2, Todo, No priority" })).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("button", { name: "Dev, 1 open" }));
  expect(mockQuery).toHaveBeenLastCalledWith("projects:getBoard", { projectId: "p1", teamId: "dev" });
  expect(screen.getByRole("button", { name: "Dev, 1 open", selected: true })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "QA, 2 open", selected: false })).toBeOnTheScreen();
  expect(headers()).toEqual(["Todo, 1"]);
  expect(screen.getByRole("button", { name: "Done, 2", expanded: false })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Dropped, 1", expanded: false })).toBeOnTheScreen();
});

test("keeps the first default Team while counts change; a Team that leaves the board falls back", async () => {
  let current: unknown = boards.qa;
  await renderBoard((args) => (args.teamId ? boards[args.teamId as "qa" | "dev"] : current));
  expect(screen.getByRole("button", { name: "QA, 2 open", selected: true })).toBeOnTheScreen();

  // Dev now has the most open issues, so getBoard's default moves to Dev; any re-render reads it.
  current = { ...boards.dev, teams: [{ _id: "dev", name: "Dev", openCount: 3 }, { _id: "qa", name: "QA", openCount: 2 }] };
  await fireEvent.press(screen.getByRole("button", { name: "Passed, 1", expanded: false }));
  expect(screen.getByRole("button", { name: "QA, 2 open", selected: true })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Dev, 3 open", selected: false })).toBeOnTheScreen();
  expect(mockQuery).toHaveBeenLastCalledWith("projects:getBoard", { projectId: "p1", teamId: "qa" });
  expect(screen.getByText("Title qa-1")).toBeOnTheScreen();

  // QA's issues leave the project: back to the current default.
  current = { ...boards.dev, teams: [{ _id: "dev", name: "Dev", openCount: 3 }] };
  await fireEvent.press(screen.getByRole("button", { name: "Passed, 1", expanded: true }));
  expect(screen.getByRole("button", { name: "Dev, 3 open", selected: true })).toBeOnTheScreen();
  expect(screen.getByText("Title dev-2")).toBeOnTheScreen();
  expect(screen.queryByText("Title qa-1")).toBeNull();
});

test("completed and cancelled states start collapsed and expand on tap", async () => {
  await renderBoard((args) => (args.teamId ? undefined : boards.dev));
  expect(screen.queryByText("Title dev-1")).toBeNull();
  expect(screen.queryByText("Title dev-4")).toBeNull();
  expect(screen.getByText("Title dev-2")).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("button", { name: "Done, 2", expanded: false }));
  expect(screen.getByRole("button", { name: "Done, 2", expanded: true })).toBeOnTheScreen();
  expect(screen.getByText("Title dev-1")).toBeOnTheScreen();
  expect(screen.getByText("Title dev-3")).toBeOnTheScreen();
  expect(screen.queryByText("Title dev-4")).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "Done, 2", expanded: true }));
  expect(screen.queryByText("Title dev-1")).toBeNull();
});

test("says when the project has no issues, or can't be shown", async () => {
  await renderBoard(() => ({ ...boards.qa, teams: [], selectedTeamId: null, states: [], issues: [] }));
  expect(screen.getByText("No issues in this project")).toBeOnTheScreen();

  await renderBoard(() => null);
  expect(screen.getByText("Project not found")).toBeOnTheScreen();
});

test("tapping an issue opens it in this tab, which marks its notifications read", async () => {
  await renderBoard();
  await fireEvent.press(screen.getByRole("button", { name: "QA-1 Title qa-1, Testing, No priority" }));
  expect(screen).toHavePathname("/projects/issue/qa-1");
  expect(screen.getByRole("header", { name: "Title qa-1" })).toBeOnTheScreen();
  expect(mockMutations["notifications:markReadForIssue"]).toHaveBeenCalledWith({ issueId: "qa-1" });
});

test("the header's + opens quick-create with the selected Team chip and this project", async () => {
  await renderBoard();
  await fireEvent.press(screen.getByRole("button", { name: "New issue" }));
  expect(screen).toHavePathname("/new-issue");
  expect(screen).toHaveSearchParams({ tab: "projects", teamId: "qa", projectId: "p1" });

  await act(() => router.back());
  await fireEvent.press(screen.getByRole("button", { name: "Dev, 1 open" }));
  await fireEvent.press(screen.getByRole("button", { name: "New issue" }));
  expect(screen).toHaveSearchParams({ tab: "projects", teamId: "dev", projectId: "p1" });
});
