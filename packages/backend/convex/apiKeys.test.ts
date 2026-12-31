/**
 * Run with: bun packages/backend/convex/apiKeys.test.ts
 * Scopes that extensions add reach past any one workspace: only superadmins may
 * give them, and only to keys bound to no workspace.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import { EXTENSION_SCOPES } from "./extensions/scopes";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const workspaceId = await t.run(async (ctx) => {
  const admin = await ctx.db.insert("users", { name: "admin", email: "admin@test.dev", platformRole: "client" });
  const root = await ctx.db.insert("users", { name: "root", email: "root@test.dev", platformRole: "superadmin" });
  const ws = await ctx.db.insert("workspaces", { name: "ws", slug: "ws", ownerId: admin });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: admin, role: "admin" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: root, role: "admin" });
  return ws;
});
const make = (name: string, scopes: string[], bound = false) =>
  t.withIdentity({ email: `${name}@test.dev` }).mutation(api.apiKeys.create, { name: "k", scopes, ...(bound && { workspaceId }) });

assert.ok(await make("admin", ["issues:read"], true));
assert.ok(await make("admin", ["issues:read"]));
for (const scope of Object.keys(EXTENSION_SCOPES)) {
  await assert.rejects(make("admin", ["issues:read", scope]), /Only superadmins/);
  await assert.rejects(make("root", [scope], true), /must be account-level/);
  assert.ok(await make("root", [scope]));
}

console.log("apiKeys.test.ts: all assertions passed");
process.exit(0);
