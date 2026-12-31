/**
 * Run with: bun packages/backend/convex/lib/milestones.test.ts
 * A milestone belongs to one project, so only that project's issues can sit in it.
 */

import assert from "node:assert/strict";
import { milestoneMismatch } from "./milestones";

const phase2 = { workspaceId: "ws1", projectId: "orders", name: "Phase 2" };

assert.equal(milestoneMismatch({ workspaceId: "ws1", projectId: "orders" }, phase2), null, "same project");
assert.match(milestoneMismatch({ workspaceId: "ws1", projectId: "accounts" }, phase2) ?? "", /Phase 2.*another project/);
assert.match(milestoneMismatch({ workspaceId: "ws1" }, phase2) ?? "", /another project/, "an issue in no project");
assert.match(milestoneMismatch({ workspaceId: "ws2", projectId: "orders" }, phase2) ?? "", /not found/, "another workspace's milestone");
assert.match(milestoneMismatch({ workspaceId: "ws1", projectId: "orders" }, null) ?? "", /not found/, "a deleted milestone");

console.log("milestones: all passed");
