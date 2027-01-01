import { checkServer, serverOrigin } from "./server-address";

test.each([
  ["  Toban.EXAMPLE.org/ ", "https://toban.example.org"],
  ["HTTPS://toban.example.org:443/", "https://toban.example.org"],
  ["https://toban.example.org:9443", "https://toban.example.org:9443"],
  ["[2001:db8::1]:8443", "https://[2001:db8::1]:8443"],
])("normalizes %s as an HTTPS origin", (address, expected) => {
  expect(serverOrigin(address)).toBe(expected);
});

test.each([
  "", "http://host", "file:///a", "//host", "https://", "https://user:pass@host",
  "https://one.example@two.example", "host\\other", "a b", "a..b", "a:70000", "host:0",
  "host?q", "host#", "host/team/issue/ABC-1", "host/..", "host/%2e", "host%2F", "127.1",
])("rejects ambiguous or non-HTTPS address %s", (address) => {
  expect(serverOrigin(address)).toBeNull();
});

const origin = "https://toban.example.org";
const url = `${origin}/api/auth/phone/ok`;
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test("a check sends no credentials and accepts only a same-origin healthy auth service", async () => {
  const fetch = jest.spyOn(global, "fetch");
  for (const [response, expected] of [

    [{ ok: true, url: "https://other.example/ok", json: async () => ({ ok: true }) }, false],
    [{ ok: false, url, json: async () => ({ ok: true }) }, false],
    [{ ok: true, url, json: async () => ({ ok: false }) }, false],
    [{ ok: true, url, json: async () => JSON.parse("<html>") }, false],
  ] as const) {
    fetch.mockResolvedValueOnce(response as Response);
    await expect(checkServer(origin)).resolves.toBe(expected);
  }
  for (const [status, value, expected] of [["success", [], true], ["error", [], false], ["success", null, false]] as const) {
    fetch.mockResolvedValueOnce({ ok: true, url, json: async () => ({ ok: true }) } as Response);
    fetch.mockResolvedValueOnce({ ok: true, url: `${origin}/api/query`, json: async () => ({ status, value }) } as Response);
    await expect(checkServer(origin)).resolves.toBe(expected);
  }
  expect(fetch).toHaveBeenCalledWith(url, expect.objectContaining({ credentials: "omit" }));
  expect(fetch).toHaveBeenCalledWith(`${origin}/api/query`, expect.objectContaining({
    credentials: "omit", method: "POST", body: JSON.stringify({ path: "workspaces:listForPhone", args: {}, format: "json" }),
  }));
});

test("an unreachable server releases the form after ten seconds", async () => {
  jest.useFakeTimers();
  jest.spyOn(global, "fetch").mockImplementation((_url, options) => new Promise((_resolve, reject) => {
    options?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  }));
  const check = checkServer(origin);
  jest.advanceTimersByTime(10000);
  await expect(check).rejects.toThrow("aborted");
});
