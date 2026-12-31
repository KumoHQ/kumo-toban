import type { ErrorEvent } from "@sentry/react-native";

// The shared mock in __mocks__, named here so jest.requireMock gets the copy crash.ts imports.
jest.mock("@sentry/react-native");

const dsn = "https://key@bugsink.example/9";

/** A fresh crash module (reporting off), with the Sentry mock and ConvexError it sees. */
function load({ dev }: { dev: boolean }) {
  Object.assign(globalThis, { __DEV__: dev });
  let modules!: {
    crash: typeof import("./crash");
    Sentry: { init: jest.Mock; captureException: jest.Mock };
    ConvexError: typeof import("convex/values").ConvexError;
  };
  jest.isolateModules(() => {
    modules = {
      crash: jest.requireActual("./crash"),
      Sentry: jest.requireMock("@sentry/react-native"),
      ConvexError: jest.requireActual<typeof import("convex/values")>("convex/values").ConvexError,
    };
  });
  return modules;
}

afterAll(() => Object.assign(globalThis, { __DEV__: true }));

test("scrubEvent removes the user, email, request, extras, device name, breadcrumbs and quoted issue text, and keeps the error", () => {
  const { crash } = load({ dev: false });
  const event = {
    type: undefined,
    exception: {
      values: [
        {
          type: "Error",
          value: 'ArgumentValidationError: Path: .title Value: "Fix \\"login\\" for Sam Rivera"',
          stacktrace: { frames: [{ filename: "app:///index.android.bundle", lineno: 10 }] },
        },
      ],
    },
    user: { id: "u1", email: "sam@example.com", username: "Sam Rivera", ip_address: "1.2.3.4" },
    request: { url: "https://x?token=1" },
    extra: { comment: "the login page is broken" },
    server_name: "Sam's Pixel",
    contexts: { device: { name: "Sam's Pixel", model: "Pixel 9" }, os: { name: "Android" } },
    breadcrumbs: [
      { category: "navigation", data: { to: "/issue/KUMO-1" } },
      { category: "console", message: "Fix login" },
      { category: "xhr", data: { url: "https://x?token=1" } },
    ],
  } as unknown as ErrorEvent;
  const out = JSON.stringify(crash.scrubEvent(event));
  for (const leak of ["u1", "sam@example.com", "Sam Rivera", "1.2.3.4", "token=1", "login", "Sam's Pixel", "KUMO-1"]) {
    expect(out).not.toContain(leak);
  }
  expect(event.exception?.values?.[0]?.value).toBe('ArgumentValidationError: Path: .title Value: "…"');
  expect(event.exception?.values?.[0]?.stacktrace?.frames).toHaveLength(1);
  expect(event.contexts?.device).toEqual({ model: "Pixel 9" });
  expect(event.breadcrumbs).toBeUndefined();
});

test("scrubEvent replaces quoted values in a thrown string's message", () => {
  const { crash } = load({ dev: false });
  const event = {
    message: `Couldn't save "Fix login for Sam"`,
    logentry: { message: `Couldn't save "Fix login for Sam"` },
  } as unknown as ErrorEvent;
  crash.scrubEvent(event);
  expect(event.message).toBe(`Couldn't save "…"`);
  expect(event.logentry?.message).toBe(`Couldn't save "…"`);
});

test("without a DSN, or in a dev build, nothing starts or sends", () => {
  for (const [dev, key] of [[false, undefined], [true, dsn]] as const) {
    const { crash, Sentry } = load({ dev });
    crash.configureCrashReporting(key);
    expect(Sentry.init).not.toHaveBeenCalled();
    expect(crash.crashReportingEnabled()).toBe(false);
    crash.reportError(new Error("boom"));
    expect(crash.sendTestError()).toBe(false);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  }
});

test("with a DSN in a release build: errors only, scrubbed, started once", () => {
  const { crash, Sentry } = load({ dev: false });
  crash.configureCrashReporting(dsn);
  crash.configureCrashReporting("https://other@bugsink.example/10");
  expect(Sentry.init).toHaveBeenCalledTimes(1);
  expect(Sentry.init).toHaveBeenCalledWith(
    expect.objectContaining({
      dsn,
      sendDefaultPii: false,
      enableAutoSessionTracking: false,
      enableAppStartTracking: false,
      enableNativeFramesTracking: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      maxBreadcrumbs: 0,
      beforeSend: crash.scrubEvent,
    }),
  );
  const options = Sentry.init.mock.calls[0]![0]!;
  expect(options.tracesSampleRate).toBeUndefined();
  expect(options.environment).toBeUndefined();
  expect(crash.crashReportingEnabled()).toBe(true);
  expect(crash.sendTestError()).toBe(true);
  expect(Sentry.captureException).toHaveBeenCalledWith(new Error("Kumo test error"));
});

test("reportError sends unexpected errors, never a ConvexError", () => {
  const { crash, Sentry, ConvexError } = load({ dev: false });
  crash.configureCrashReporting(dsn);
  crash.reportError(new ConvexError("Only members can comment"));
  expect(Sentry.captureException).not.toHaveBeenCalled();
  const error = new Error("[CONVEX M(comments:create)] Server Error");
  crash.reportError(error);
  expect(Sentry.captureException).toHaveBeenCalledWith(error);
});
