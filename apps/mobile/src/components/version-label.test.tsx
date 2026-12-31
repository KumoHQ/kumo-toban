import * as Sentry from "@sentry/react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";

import { configureCrashReporting } from "@/lib/crash";

import { VersionLabel } from "./version-label";

jest.mock("expo-constants", () => ({ expoConfig: { version: "1.0.0" } }));

test("long-pressing the version offers a test error only when reporting is on, and sends it only on Send", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await render(<VersionLabel />);
  await fireEvent(screen.getByText("Version 1.0.0"), "longPress");
  expect(alert).not.toHaveBeenCalled();

  Object.assign(globalThis, { __DEV__: false });
  configureCrashReporting("https://key@bugsink.example/9");
  Object.assign(globalThis, { __DEV__: true });
  await render(<VersionLabel />);
  await fireEvent(screen.getByText("Version 1.0.0"), "longPress");
  const [title, , buttons] = alert.mock.lastCall as [string, string, AlertButton[]];
  expect(title).toBe("Send a test error?");
  expect(buttons.map((button) => button.text)).toEqual(["Cancel", "Send"]);
  expect(buttons[0]!.onPress).toBeUndefined();
  expect(Sentry.captureException).not.toHaveBeenCalled();

  buttons.find((button) => button.text === "Send")!.onPress!();
  expect(Sentry.captureException).toHaveBeenCalledWith(new Error("Kumo test error"));
  expect(alert).toHaveBeenLastCalledWith("Test error sent");
});
