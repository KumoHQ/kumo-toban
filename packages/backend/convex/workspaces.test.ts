/**
 * Run with: bun packages/backend/convex/workspaces.test.ts
 * The phone's workspace list.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const member = await ctx.db.insert("users", { name: "member", email: "member@test.dev", platformRole: "client" });
  await ctx.db.insert("users", { name: "staff", email: "staff@test.dev", platformRole: "staff" });
  const workspace = (slug: string, extra: { hiddenFromDashboard?: boolean } = {}) =>
    ctx.db.insert("workspaces", { name: slug, slug, ownerId: member, ...extra });
  const mine = await workspace("mine");
  const hidden = await workspace("hidden", { hiddenFromDashboard: true });
  await ctx.db.insert("workspaceMembers", { workspaceId: mine, userId: member, role: "member" });
  await ctx.db.insert("workspaceMembers", { workspaceId: hidden, userId: member, role: "member" });
  return { mine, hidden };
});
const listed = async (email?: string) =>
  (await (email ? t.withIdentity({ email }) : t).query(api.workspaces.listForPhone, {})).map((w) => w._id);

assert.deepEqual(await listed("member@test.dev"), [ids.mine, ids.hidden], "a member sees their workspaces, hidden ones too");
assert.deepEqual(await listed("staff@test.dev"), [ids.mine], "staff don't see a hidden workspace they aren't a member of");
assert.deepEqual(await listed("nobody@test.dev"), [], "no user row: nothing");
assert.deepEqual(await listed(), [], "signed out: nothing");
