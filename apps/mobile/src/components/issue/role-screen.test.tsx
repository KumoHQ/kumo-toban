import { ConvexError } from "convex/values";
import { router, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Alert, Text } from "react-native";

import { RoleScreen } from "./role-screen";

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

afterEach(() => jest.clearAllMocks());

const user = (_id: string, name: string) => ({ _id, name, email: `${name.split(" ")[0].toLowerCase()}@example.com`, avatarUrl: null });
const reads: Record<string, unknown> = {
  "issues:getForPhone": {
    _id: "i1",
    workspaceId: "w1",
    roles: { productLead: null, designer: user("u2", "Omar Rao"), developer: null, qa: null },
  },
  "members:list": [
    { _id: "m1", userId: "u2", user: user("u2", "Omar Rao") },
    { _id: "m2", userId: "u1", user: user("u1", "Asha Shah") },
    { _id: "m3", userId: "u9", user: null },
    { _id: "m4", userId: "u3", user: user("u3", "Meera Iyer") },
  ],
};

/** The Designer picker, pushed over a stand-in issue screen. */
async function renderPicker(overrides: Record<string, unknown> = {}) {
  const all = { ...reads, ...overrides };
  mockQuery.mockImplementation((name: string, args: unknown) => (args === "skip" ? undefined : all[name]));
  await renderRouter({ _layout: () => <Stack />, index: () => <Text>issue</Text>, role: RoleScreen }, { initialUrl: "/" });
  await act(() => router.push({ pathname: "/role", params: { issueId: "i1", role: "designer" } }));
}

/** The rows, without the sheet's Close. */
const names = () => screen.getAllByRole("button").map((row) => row.props.accessibilityLabel).slice(1);

test("Nobody, then the workspace's members by name, with the current holder checked", async () => {
  await renderPicker();
  expect(screen.getByRole("header", { name: "Who does Design?" })).toBeOnTheScreen();
  expect(mockQuery).toHaveBeenCalledWith("members:list", { workspaceId: "w1" });
  expect(names()).toEqual(["Nobody", "Asha Shah, asha@example.com", "Meera Iyer, meera@example.com", "Omar Rao, omar@example.com"]);
  expect(screen.getByRole("button", { name: "Omar Rao, omar@example.com" })).toBeSelected();
  expect(screen.getByRole("button", { name: "Nobody" })).not.toBeSelected();
});

test("nothing shows while the issue loads, so Nobody isn't checked for a holder on the way", async () => {
  await renderPicker({ "issues:getForPhone": undefined });
  expect(screen.queryByRole("button", { name: "Nobody" })).toBeNull();
  expect(screen.queryByLabelText("Search people")).toBeNull();
});

test("search filters by name and email, ignoring case", async () => {
  await renderPicker();
  const search = screen.getByLabelText("Search people");
  await fireEvent.changeText(search, "  RAO ");
  expect(names()).toEqual(["Nobody", "Omar Rao, omar@example.com"]);
  await fireEvent.changeText(search, "Meera@EXAMPLE");
  expect(names()).toEqual(["Nobody", "Meera Iyer, meera@example.com"]);
  await fireEvent.changeText(search, "nobody");
  expect(names()).toEqual(["Nobody"]);
});

test("Nobody clears the Role with null; a person sets it; both go back", async () => {
  await renderPicker();
  await fireEvent.press(screen.getByRole("button", { name: "Nobody" }));
  expect(mockMutations["issues:update"]).toHaveBeenCalledWith({ issueId: "i1", designerId: null });
  expect(screen).toHavePathname("/");

  await act(() => router.push({ pathname: "/role", params: { issueId: "i1", role: "designer" } }));
  await fireEvent.press(screen.getByRole("button", { name: "Asha Shah, asha@example.com" }));
  expect(mockMutations["issues:update"]).toHaveBeenLastCalledWith({ issueId: "i1", designerId: "u1" });

  // The current holder again changes nothing.
  await act(() => router.push({ pathname: "/role", params: { issueId: "i1", role: "designer" } }));
  await fireEvent.press(screen.getByRole("button", { name: "Omar Rao, omar@example.com" }));
  expect(mockMutations["issues:update"]).toHaveBeenCalledTimes(2);
  expect(screen).toHavePathname("/");
});

test("a double tap goes back once and saves once", async () => {
  await renderPicker();
  // Hold the back, as a pop still animating does, so the second tap lands on the same picker.
  const back = jest.spyOn(router, "back").mockImplementation(() => {});
  const nobody = screen.getByRole("button", { name: "Nobody" });
  await fireEvent.press(nobody);
  await fireEvent.press(nobody);
  expect(back).toHaveBeenCalledTimes(1);
  expect(mockMutations["issues:update"]).toHaveBeenCalledTimes(1);
  back.mockRestore();
});

test("a refused change shows the server's reason", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderPicker();
  mockMutations["issues:update"].mockRejectedValueOnce(new ConvexError("You can only edit issues you created or are assigned to"));
  await fireEvent.press(screen.getByRole("button", { name: "Nobody" }));
  expect(alert).toHaveBeenCalledWith("Couldn't change the Designer", "You can only edit issues you created or are assigned to");
});
