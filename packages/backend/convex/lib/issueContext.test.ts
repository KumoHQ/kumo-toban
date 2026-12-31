/**
 * Run with: bun packages/backend/convex/lib/issueContext.test.ts
 */
import assert from "node:assert/strict";
import { shapeAttachment, shapeLinkedIssue } from "./issueContext";

// link/url wins
assert.equal(shapeAttachment({ _id: "a1", type: "link", name: "docs", url: "https://x/doc" }, null).signedUrl, "https://x/doc");
// file with storage → freshly signed url
assert.equal(shapeAttachment({ _id: "a2", type: "image", name: "m.png", storageId: "s" }, "https://signed").signedUrl, "https://signed");
// stored url wins over signed
assert.equal(shapeAttachment({ _id: "a3", type: "image", name: "m", url: "https://u", storageId: "s" }, "https://signed").signedUrl, "https://u");
// neither → undefined, but row still shaped
const none = shapeAttachment({ _id: "a4", type: "image", name: "gone", storageId: "s" }, null);
assert.equal(none.signedUrl, undefined);
assert.deepEqual({ _id: none._id, type: none.type, name: none.name }, { _id: "a4", type: "image", name: "gone" });

// linked issue present / missing
assert.deepEqual(
  shapeLinkedIssue({ type: "blocks" }, { _id: "i9", identifier: "DEV-2", title: "T", status: "Done" }),
  { type: "blocks", issue: { _id: "i9", identifier: "DEV-2", title: "T", status: "Done" } },
);
assert.equal(shapeLinkedIssue({ type: "related" }, null), null);

console.log("issueContext: ok");
