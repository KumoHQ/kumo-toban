/** Run: bun apps/web/src/lib/safe-path.test.ts */
import assert from "node:assert/strict";
import { safePath } from "@/lib/safe-path";

for (const path of ["/", "/reviews/abc", "/lantern/team/1/issues?issue=2#comment"]) assert.equal(safePath(path), path);
for (const elsewhere of [null, "", "reviews", "https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "//", "/.//evil.test", "/a/..//evil.test", "/%2e//evil.test", "/.\\/evil.test", "javascript:alert(1)"]) {
  assert.equal(safePath(elsewhere), null, JSON.stringify(elsewhere));
}

console.log("ok");
