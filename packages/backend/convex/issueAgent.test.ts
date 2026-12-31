/**
 * Run with: bun packages/backend/convex/issueAgent.test.ts
 * The AI reads code only from the repos a workspace connected, although its
 * GitHub token may reach more.
 */

import assert from "node:assert/strict";

import { repoFilePath, searchRepoCode } from "./issueAgent";

assert.equal(repoFilePath("kumo/web", "/src/./app/[slug]/a b.ts"), "/repos/kumo/web/contents/src/app/%5Bslug%5D/a%20b.ts");
assert.equal(repoFilePath("kumo/web", "a/%2e%2e/b?ref=x#y"), "/repos/kumo/web/contents/a/%252e%252e/b%3Fref%3Dx%23y");
for (const path of ["../../../other/secret/contents/.env", "src/../../x", ".."]) {
  assert.throws(() => repoFilePath("kumo/web", path), /Not a path in kumo\/web/);
}

let asked = "";
globalThis.fetch = (async (url: string) => {
  asked = new URL(url).searchParams.get("q")!;
  const item = (full_name: string) => ({ name: "a.ts", path: "src/a.ts", repository: { full_name } });
  return Response.json({ items: [item("Kumo/Web"), item("other/secret"), item("kumo/api")] });
}) as unknown as typeof fetch;
const found = await searchRepoCode("token repo:other/secret", ["kumo/web", "kumo/api"], "t");
assert.equal(asked, "token repo:other/secret repo:kumo/web repo:kumo/api");
assert.deepEqual(found.map((f) => f.repo), ["Kumo/Web", "kumo/api"]);

console.log("issueAgent.test.ts: all assertions passed");
