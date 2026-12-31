/**
 * Run with: bun packages/backend/convex/issueTemplates.test.ts
 * Saving a template can take its type and priority off again, and leaves
 * whatever the caller does not name as it was.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const workspaceId = await t.run(async (ctx) => {
  const userId = await ctx.db.insert("users", { name: "me", email: "me@test.dev", platformRole: "client" });
  const id = await ctx.db.insert("workspaces", { name: "main", slug: "main", ownerId: userId });
  await ctx.db.insert("workspaceMembers", { workspaceId: id, userId, role: "member" });
  return id;
});
const me = t.withIdentity({ email: "me@test.dev" });
const checklistItems = [{ name: "Before review", items: ["Tests pass"] }];
const templateId = await me.mutation(api.issueTemplates.create, { workspaceId, name: "Bug", type: "bug", priority: "high", checklistItems });
const saved = async () => (await me.query(api.issueTemplates.getById, { templateId }))!;

await me.mutation(api.issueTemplates.update, { templateId, name: "Bug report" });
assert.equal((await saved()).type, "bug", "what is not named stays");
assert.equal((await saved()).priority, "high");

await me.mutation(api.issueTemplates.update, { templateId, type: null, priority: null });
assert.equal((await saved()).type, undefined, "null takes the type off");
assert.equal((await saved()).priority, undefined, "and the priority");
assert.deepEqual((await saved()).checklistItems, checklistItems);

console.log("issueTemplates: all assertions passed");
