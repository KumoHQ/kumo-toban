import { reloadAppAsync } from "expo";

const mockStore = new Map<string, string>();
let mockWebUrl = "";
jest.mock("../../app.settings.json", () => ({ get webUrl() { return mockWebUrl; } }));
jest.mock("expo", () => ({
  reloadAppAsync: jest.fn(async () => {}),
  uuid: { v4: () => "92a235a0-dda4-4f96-940b-07ab601694fe" },
}));
jest.mock("expo-constants", () => ({ expoConfig: { scheme: "test" } }));
jest.mock("expo-secure-store", () => ({
  getItem: (key: string) => mockStore.get(key) ?? null,
  setItem: (key: string, value: string) => mockStore.set(key, value),
}));
jest.mock("expo-file-system", () => ({ File: jest.fn(() => ({ exists: true })), Paths: { document: "/docs" } }));
jest.mock("@kumo-toban/env/native", () => ({ env: {
  EXPO_PUBLIC_CONVEX_URL: "https://fixed.cloud",
  EXPO_PUBLIC_CONVEX_SITE_URL: "https://fixed.site",
} }));

function loadServer() {
  return jest.requireActual<typeof import("./server")>("./server");
}

beforeEach(() => {
  jest.resetModules();
  mockStore.clear();
  mockWebUrl = "";
});

test("no default server and no swapping the address underneath a running session", () => {
  const { getServer, connectServer } = loadServer();
  expect(getServer()).toBeNull();
  expect(() => connectServer("http://one.example")).toThrow();
  const first = connectServer("https://one.example");
  expect(first.authUrl).toBe(first.webUrl);
  expect(first.convexUrl).toBe(first.webUrl);
  expect(() => connectServer("https://two.example")).toThrow();
  jest.resetModules();
  expect(loadServer().getServer()).toEqual(first);
});

test("offline disconnect removes the selection, credentials and workspace preferences", async () => {
  const { connectServer, forgetServer } = loadServer();
  const { storagePrefix } = connectServer("https://one.example");
  for (const name of ["cookie", "session_data", "workspace", "last_team"]) mockStore.set(`${storagePrefix}_${name}`, "private");
  await forgetServer();
  expect([...mockStore.values()]).not.toContain("private");
  expect(jest.requireMock<{ reloadAppAsync: typeof reloadAppAsync }>("expo").reloadAppAsync).toHaveBeenCalledTimes(1);
  jest.resetModules();
  expect(loadServer().getServer()).toBeNull();
});

test("a fixed build preserves its endpoints and keychain prefix and ignores a saved selection", () => {
  mockWebUrl = "https://fixed.example";
  mockStore.set("test_server", "bad data");
  const { getServer, connectServer } = loadServer();
  expect(getServer()).toEqual({ webUrl: mockWebUrl, authUrl: "https://fixed.site", convexUrl: "https://fixed.cloud", storagePrefix: "test" });
  expect(() => connectServer("https://two.example")).toThrow();
});
