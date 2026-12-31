import { expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

let session: unknown;
mock.module("@/lib/auth-client", () => ({ authClient: { useSession: () => ({ data: session }) } }));
const { KeyboardNavigationProvider } = await import("./keyboard-navigation-context");

const render = () => renderToStaticMarkup(<KeyboardNavigationProvider>Pay</KeyboardNavigationProvider>);

// It wraps every page. On a host without /api/auth the session request answers with a page: data, but no user in it.
test("renders when the session answer has no user", () => {
  session = "<!DOCTYPE html>";
  expect(render()).toBe("Pay");
});

test("renders signed out and signed in", () => {
  session = null;
  expect(render()).toBe("Pay");
  session = { user: { id: "u1" } };
  expect(render()).toBe("Pay");
});
