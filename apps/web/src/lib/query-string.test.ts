/** Run with: bun apps/web/src/lib/query-string.test.ts */
import assert from "node:assert/strict";
import { updateQuery } from "@/lib/query-string";

const location = { pathname: "/acme/dashboard", search: "?team=a&team=b&issue=1" };
const replaceState = (_: unknown, __: string, url: string) => {
  location.search = url.slice(location.pathname.length);
};
Object.assign(globalThis, { window: { location, history: { replaceState } } });

updateQuery({ issue: "2" });
assert.equal(location.search, "?team=a&team=b&issue=2", "a param given twice stays, the named one changes");
updateQuery({ team: ["c", "d"], issue: null });
assert.equal(location.search, "?team=c&team=d");
updateQuery({ team: [] });
assert.equal(location.search, "", "no question mark without params");
