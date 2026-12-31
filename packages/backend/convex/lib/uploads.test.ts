/**
 * Run with: bun packages/backend/convex/lib/uploads.test.ts
 * The upload rule as MCP applies it: on the Blob that gets stored.
 */

import assert from "node:assert/strict";
import { uploadBlob } from "./uploads";

const html = new TextEncoder().encode("<script>alert(1)</script>");

// A type the Blob can't parse becomes "", so it's refused as typeless, not accepted as text/plain.
const sneaky = uploadBlob(html, "text/plain;\u0100");
assert.equal(sneaky.blob.type, "");
assert.equal(sneaky.refused, "This file type isn't allowed.");

assert.equal(uploadBlob(html, "text/html").refused, "This file type isn't allowed.");
assert.equal(uploadBlob(html, "Image/SVG+XML; charset=utf-8").refused, "This file type isn't allowed.");

const png = uploadBlob(new Uint8Array([137, 80, 78, 71]), "image/png");
assert.equal(png.refused, null);
assert.equal(png.blob.type, "image/png");

console.log("uploads: all passed");
