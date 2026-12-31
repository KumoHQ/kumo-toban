import { renderHook } from "@testing-library/react-native";
import { router } from "expo-router";

import { useBackOnce } from "./back-once";

// Focus as a plain effect: focused while mounted, blurred on unmount. The screen's events by name.
const mockListeners: Record<string, () => void> = {};
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  useFocusEffect: (effect: () => () => void) => jest.requireActual("react").useEffect(effect, [effect]),
  useNavigation: () => mockNavigation,
}));
const mockNavigation = {
  addListener: (event: string, listener: () => void) => {
    mockListeners[event] = listener;
    return () => delete mockListeners[event];
  },
};

beforeEach(() => jest.mocked(router.back).mockClear());

test("goes back once, however often it's called", async () => {
  const { result } = await renderHook(useBackOnce);
  expect(result.current()).toBe(true);
  expect(result.current()).toBe(false);
  expect(router.back).toHaveBeenCalledTimes(1);
});

test("a save that finishes after the screen was dismissed doesn't pop another screen", async () => {
  const { result, unmount } = await renderHook(useBackOnce);
  const back = result.current;
  await unmount();
  expect(back()).toBe(false);
  expect(router.back).not.toHaveBeenCalled();
});

test("a back the screen refused can be tried again", async () => {
  const { result } = await renderHook(useBackOnce);
  expect(result.current()).toBe(true);
  mockListeners.removePrevented();
  expect(result.current()).toBe(true);
  expect(result.current()).toBe(false);
  expect(router.back).toHaveBeenCalledTimes(2);
});
