import * as WebBrowser from "expo-web-browser";

import { asIdentifier, issueWebUrl, parseIssueLink, redirectSystemPath } from "./issue-link";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "opened" })) }));
// The real env needs the Convex URLs (and is ESM). Its default web URL, with a trailing slash.
jest.mock("@/lib/server", () => ({ getServer: () => ({ webUrl: "https://kumo.example.com/" }), requireServer: () => ({ webUrl: "https://kumo.example.com/" }) }));
afterEach(() => jest.clearAllMocks());

test("an identifier is a letter, then letters or digits, a dash and digits; it's trimmed and uppercased", () => {
  expect(asIdentifier("KUMO-54")).toBe("KUMO-54");
  expect(asIdentifier("  kumo-54 ")).toBe("KUMO-54");
  expect(asIdentifier("Dev2-7")).toBe("DEV2-7");
  for (const text of ["KUMO", "KUMO-", "-54", "2KUMO-54", "KUMO 54", "KUMO-54a", "KUMO_54", "fix login", ""]) {
    expect(asIdentifier(text)).toBeNull();
  }
});

const kumo54 = { slug: "acme", identifier: "KUMO-54" };

test("an issue's web link, under any case, with a trailing slash, a query or a fragment", () => {
  for (const url of [
    "https://kumo.example.com/acme/issue/KUMO-54",
    "https://kumo.example.com/acme/issue/kumo-54",
    "https://kumo.example.com/Acme/Issue/Kumo-54",
    "https://kumo.example.com/acme/issue/KUMO-54/",
    "https://kumo.example.com/acme/issue/KUMO-54?comment=c1&x=%2F",
    "https://kumo.example.com/acme/issue/KUMO-54/?utm_source=slack#activity",
    "https://kumo.example.com/acme/issue/KUMO-54?next=/other/issue/OTHER-1",
    "HTTPS://KUMO.EXAMPLE.COM/acme/issue/KUMO-54",
    "  https://kumo.example.com/acme/issue/KUMO-54 ",
  ]) {
    expect([url, parseIssueLink(url)]).toEqual([url, kumo54]);
  }
});

test("the same path under either app scheme, with the workspace as the host or after three slashes", () => {
  for (const url of [
    "kumotoban://acme/issue/KUMO-54",
    "kumotoban-dev://acme/issue/KUMO-54",
    "kumotoban-dev:///acme/issue/kumo-54/",
    "kumotoban://acme/issue/KUMO-54?x=1",
  ]) {
    expect([url, parseIssueLink(url)]).toEqual([url, kumo54]);
  }
  expect(parseIssueLink("kumotoban://my-team-2/issue/DEV2-7")).toEqual({ slug: "my-team-2", identifier: "DEV2-7" });
});

test("anything else isn't an issue link", () => {
  for (const url of [
    "https://kumo.example.com/",
    "https://kumo.example.com/acme",
    "https://kumo.example.com/acme/my-issues",
    "https://kumo.example.com/acme/issue",
    "https://kumo.example.com/acme/issue/",
    "https://kumo.example.com/acme/issues/KUMO-54",
    "https://kumo.example.com/acme/issue/KUMO-54/activity",
    "https://kumo.example.com/a/acme/issue/KUMO-54",
    "https://kumo.example.com/acme/issue/KUMO",
    "https://kumo.example.com/acme/issue/54",
    "https://kumo.example.com/acme/issue/KUMO-54a",
    "https://kumo.example.com/acme/issue/KUMO%2D54",
    "https://kumo.example.com/-acme/issue/KUMO-54",
    "https://kumo.example.com/ac_me/issue/KUMO-54",
    // Another site's, however it dresses up.
    "https://phish.example/acme/issue/KUMO-54",
    "https://kumo.example.com.phish.example/acme/issue/KUMO-54",
    "https://kumo.example.com@phish.example/acme/issue/KUMO-54",
    "https://phish.example/?u=https://kumo.example.com/acme/issue/KUMO-54",
    "https://kumo.example.com:8443/acme/issue/KUMO-54",
    "https://billing.example.com/acme/issue/KUMO-54",
    "http://kumo.example.com/acme/issue/KUMO-54",
    "kumotoban://",
    "kumotoban:///",
    "kumotoban://open/acme/KUMO-54",
    "kumotoban-dev://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081",
    "mailto:someone@example.com",
    "",
  ]) {
    expect([url, parseIssueLink(url)]).toEqual([url, null]);
  }
});

test("an issue link becomes the open route, cold or warm, and nothing opens in the browser", () => {
  for (const initial of [true, false]) {
    expect(redirectSystemPath({ path: "https://kumo.example.com/acme/issue/kumo-54?x=1", initial })).toBe("/open/acme/KUMO-54");
    expect(redirectSystemPath({ path: "kumotoban-dev://acme/issue/KUMO-54", initial })).toBe("/open/acme/KUMO-54");
  }
  expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
});

test("any other link to the web app opens in the in-app browser; the app stays put, or starts on Inbox", () => {
  const url = "https://kumo.example.com/acme/issue/KUMO-54/activity";
  expect(redirectSystemPath({ path: url, initial: false })).toBeNull();
  expect(redirectSystemPath({ path: url, initial: true })).toBe("/");
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledTimes(2);
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(url);
});

test("another site's https link, which any Android app can send, opens nothing and leaves the app as it was", () => {
  for (const path of [
    "https://phish.example/acme/issue/KUMO-54",
    "https://phish.example/login",
    "https://kumo.example.com@phish.example/acme/issue/KUMO-54",
  ]) {
    expect(redirectSystemPath({ path, initial: false })).toBeNull();
    expect(redirectSystemPath({ path, initial: true })).toBe("/");
  }
  expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
});

test("an issue's web page, on the web app's URL without its trailing slash", () => {
  expect(issueWebUrl("acme", "KUMO-54")).toBe("https://kumo.example.com/acme/issue/KUMO-54");
});

test("the app's own and the dev client's links pass through untouched", () => {
  for (const path of ["kumotoban:///", "kumotoban-dev://expo-development-client/?url=http%3A%2F%2F10.0.2.2%3A8081", "http://10.0.2.2:8081"]) {
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  }
  expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled();
});
