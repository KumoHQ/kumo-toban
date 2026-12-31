import { router, Stack } from "expo-router";
import { act, fireEvent, renderRouter, screen } from "expo-router/testing-library";
import { Text } from "react-native";

import { DueDateSheet } from "./due-date-sheet";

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
type MockPickerProps = { value: Date; onValueChange: (event: unknown, date: Date) => void };
/** The native calendar as one button that picks 5 Dec 2030 at 3:45 pm. */
jest.mock("@expo/ui/community/datetime-picker", () => {
  const { createElement } = jest.requireActual("react");
  const { Pressable } = jest.requireActual("react-native");
  return {
    DateTimePicker: ({ onValueChange }: MockPickerProps) =>
      createElement(Pressable, {
        accessibilityRole: "button",
        accessibilityLabel: "Pick 5 Dec",
        onPress: () => onValueChange({}, new Date(2030, 11, 5, 15, 45)),
      }),
  };
});

afterEach(() => jest.clearAllMocks());

async function renderSheet(issue: unknown) {
  mockQuery.mockImplementation(() => issue);
  await renderRouter(
    { _layout: () => <Stack />, index: () => <Text>list</Text>, workspaces: () => <Text>under</Text>, "due-date": DueDateSheet },
    { initialUrl: "/" },
  );
  // The sheet opens over a screen (the issue, here any route), itself over a list: a second back would show the list.
  await act(() => router.push("/workspaces"));
  await act(() => router.push({ pathname: "/due-date", params: { issueId: "i1" } }));
}

test("a picked day saves as its local midnight and goes back", async () => {
  await renderSheet({ _id: "i1", dueDate: undefined });
  await fireEvent.press(screen.getByRole("button", { name: "Pick 5 Dec" }));
  expect(mockMutations["issues:update"]).toHaveBeenCalledWith({ issueId: "i1", dueDate: new Date(2030, 11, 5).getTime() });
  expect(screen).toHavePathname("/workspaces");
});

test("a double tap goes back and saves once, so it can't pop the issue screen too", async () => {
  await renderSheet({ _id: "i1", dueDate: undefined });
  // Hold the back, as a pop still animating does, so the second tap lands on the same sheet.
  const back = jest.spyOn(router, "back").mockImplementation(() => {});
  const pick = screen.getByRole("button", { name: "Pick 5 Dec" });
  await fireEvent.press(pick);
  await fireEvent.press(pick);
  expect(back).toHaveBeenCalledTimes(1);
  expect(mockMutations["issues:update"]).toHaveBeenCalledTimes(1);
  back.mockRestore();
});

test("an issue that's gone or hidden closes the see-through screen instead of blocking touches", async () => {
  await renderSheet(null);
  expect(screen).toHavePathname("/workspaces");
});
