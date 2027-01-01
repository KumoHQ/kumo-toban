import * as Sentry from "@sentry/react-native";
import { render, screen } from "@testing-library/react-native";
import { ConvexError } from "convex/values";

import { configureCrashReporting } from "@/lib/crash";

import { ErrorBoundary } from "./error-boundary";

jest.mock("@/lib/server", () => ({ canChooseServer: false }));

beforeAll(() => {
  // Reporting on, as in a release build with a DSN.
  Object.assign(globalThis, { __DEV__: false });
  configureCrashReporting("https://key@bugsink.example/9");
  Object.assign(globalThis, { __DEV__: true });
});

test("the root boundary reports what it catches, never a ConvexError, and offers a retry", async () => {
  await render(<ErrorBoundary error={new ConvexError("Not authenticated")} retry={jest.fn()} />);
  expect(screen.getByRole("button", { name: "Retry" })).toBeOnTheScreen();
  expect(Sentry.captureException).not.toHaveBeenCalled();

  const error = new Error("[CONVEX Q(issues:get)] Server Error");
  await render(<ErrorBoundary error={error} retry={jest.fn()} />);
  expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  expect(Sentry.captureException).toHaveBeenCalledWith(error);
});
