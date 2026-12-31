import { ConvexError } from "convex/values";
import { router, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Alert, Text } from "react-native";

import { MoveScreen } from "./move-screen";

const mockQuery = jest.fn();
const mockMutations: Record<string, jest.Mock> = {};
const mockMutation = (run: jest.Mock) => Object.assign(run, { withOptimisticUpdate: () => run });
jest.mock("convex/react", () => {
  const { getFunctionName } = jest.requireActual("convex/server");
  return {
    useQuery: (query: unknown, args: unknown) => mockQuery(getFunctionName(query), args),
    useMutation: (mutation: unknown) => (mockMutations[getFunctionName(mutation)] ??= mockMutation(jest.fn(async () => ({ moved: 1, skipped: 0 })))),
  };
});

afterEach(() => jest.clearAllMocks());

const team = (_id: string, name: string) => ({ _id, name });
// QA's default isn't its first state, so pre-selecting the first would pick the wrong one.
const qaStates = [
  { _id: "s1", name: "Testing", color: "#0a0", isDefault: false },
  { _id: "s2", name: "Ready For Testing", color: "#00a", isDefault: true },
];

async function renderMove(teams = [team("t1", "Dev"), team("t2", "QA")]) {
  const reads: Record<string, unknown> = {
    "issues:getForPhone": { _id: "i1", teamId: "t1", workspaceId: "w1" },
    "teams:list": teams,
    "workflows:listByTeam": qaStates,
  };
  mockQuery.mockImplementation((name: string, args: unknown) => (args === "skip" ? undefined : reads[name]));
  await renderRouter({ _layout: () => <Stack />, index: () => <Text>issue</Text>, move: MoveScreen }, { initialUrl: "/" });
  await act(() => router.push({ pathname: "/move", params: { issueId: "i1" } }));
}

const buttons = () => screen.getAllByRole("button").map((row) => row.props.accessibilityLabel);

test("pick a Team, then its states with the default pre-selected, then Move", async () => {
  await renderMove();
  // The issue's own Team isn't offered, and no states show until a Team is picked.
  expect(screen.queryByRole("button", { name: "Dev" })).toBeNull();
  expect(mockQuery).toHaveBeenCalledWith("workflows:listByTeam", "skip");
  expect(screen.queryByRole("button", { name: "Move to QA" })).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "QA" }));
  expect(screen.getByRole("button", { name: "QA" })).toBeSelected();
  expect(mockQuery).toHaveBeenCalledWith("workflows:listByTeam", { teamId: "t2" });
  expect(screen.getByRole("button", { name: "Ready For Testing" })).toBeSelected();
  expect(screen.getByRole("button", { name: "Testing" })).not.toBeSelected();

  await fireEvent.press(screen.getByRole("button", { name: "Move to QA" }));
  expect(mockMutations["issues:bulkMoveToTeam"]).toHaveBeenCalledWith({ issueIds: ["i1"], targetTeamId: "t2", targetStatus: "Ready For Testing" });
  expect(screen).toHavePathname("/");
});

test("another state can be picked instead of the default", async () => {
  await renderMove();
  await fireEvent.press(screen.getByRole("button", { name: "QA" }));
  await fireEvent.press(screen.getByRole("button", { name: "Testing" }));
  expect(screen.getByRole("button", { name: "Ready For Testing" })).not.toBeSelected();
  await fireEvent.press(screen.getByRole("button", { name: "Move to QA" }));
  expect(mockMutations["issues:bulkMoveToTeam"]).toHaveBeenCalledWith({ issueIds: ["i1"], targetTeamId: "t2", targetStatus: "Testing" });
});

test("search filters the Teams; with no other Team it says so", async () => {
  await renderMove(["Dev", "QA", "Design", "Ops", "Sales"].map((name, i) => team(`t${i + 1}`, name)));
  await fireEvent.changeText(screen.getByLabelText("Search teams"), "s");
  expect(buttons()).toEqual(["Close", "Design", "Ops", "Sales"]);
  expect(screen.queryByText("No other teams available")).toBeNull();

  await renderMove([team("t1", "Dev")]);
  expect(screen.getByText("No other teams available")).toBeOnTheScreen();
  expect(buttons()).toEqual(["Close"]);
});

test("a refused move stays on the screen and shows the server's reason", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderMove();
  await fireEvent.press(screen.getByRole("button", { name: "QA" }));
  mockMutations["issues:bulkMoveToTeam"].mockRejectedValueOnce(new ConvexError("You can only edit issues you created or are assigned to"));
  await fireEvent.press(screen.getByRole("button", { name: "Move to QA" }));
  expect(alert).toHaveBeenCalledWith("Couldn't move the issue", "You can only edit issues you created or are assigned to");
  expect(screen).toHavePathname("/move");
  expect(screen.getByRole("button", { name: "Move to QA" })).toBeEnabled();
});
