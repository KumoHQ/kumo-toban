/**
 * Run with: bun packages/backend/convex/mcp/errors.test.ts
 * MCP callers see an error's message, not Convex's wrapping around it.
 */

import assert from "node:assert/strict";
import { toolErrorMessage } from "./errors";

assert.equal(
  toolErrorMessage(new Error('Uncaught Error: Milestone "X" belongs to another project.\n    at handler (../../convex/api/internal.ts:570:20)\n')),
  'Milestone "X" belongs to another project.',
);
assert.equal(
  toolErrorMessage(new Error("[Request ID: 146ce42d9d93dd29] Server Error\nUncaught ConvexError: Not allowed\n    at handler (x.ts:1:1)")),
  "Not allowed",
);
assert.equal(toolErrorMessage(new Error('Issue "NOPE-999" not found in that workspace.')), 'Issue "NOPE-999" not found in that workspace.', "plain messages pass through");
assert.equal(toolErrorMessage("boom"), "boom");
assert.equal(toolErrorMessage(undefined), "Tool execution failed");

console.log("mcp errors: all passed");
