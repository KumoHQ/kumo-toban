/** Run with: bun packages/backend/convex/invitations.test.ts */
import assert from "node:assert/strict";
import { convexTest } from "convex-test";
import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const { ws, teamId } = await t.run(async (ctx) => {
  const owner = await ctx.db.insert("users", { name: "Owner", email: "owner@test.dev", platformRole: "client" });
  const ws = await ctx.db.insert("workspaces", { name: "Lantern", slug: "lantern", ownerId: owner });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: owner, role: "owner" });
  const teamId = await ctx.db.insert("teams", { workspaceId: ws, name: "Web", identifier: "WEB", isPrivate: false, issueCounter: 1 });
  return { ws, teamId };
});
const as = (email: string) => t.withIdentity({ email, name: email });
const invite = async () => (await as("owner@test.dev").mutation(api.invitations.create, { workspaceId: ws, role: "member", teamIds: [teamId] })).token;

const token = await invite();
assert.equal((await t.query(api.invitations.getByToken, { token }))?.workspaceName, "Lantern", "readable before signing in");
assert.equal(await t.query(api.invitations.getByToken, { token: "nothing" }), null);
const seenBy = async (email: string) => (await as(email).query(api.invitations.getByToken, { token }))?.memberSlug;
assert.equal(await seenBy("owner@test.dev"), "lantern", "says that the reader is in it already");
assert.equal(await seenBy("new@test.dev"), undefined);

const joined = await as("new@test.dev").mutation(api.invitations.accept, { token });
assert.deepEqual(joined, { workspaceId: ws, slug: "lantern" }, "says which workspace to open");
assert.equal(await seenBy("new@test.dev"), "lantern");
await t.run(async (ctx) => {
  assert.equal((await ctx.db.query("teamMembers").collect()).length, 1, "and joined the invitation's team");
});

await assert.rejects(as("late@test.dev").mutation(api.invitations.accept, { token }), /already been accepted/, "one invitation, one person");
await assert.rejects(as("new@test.dev").mutation(api.invitations.accept, { token: await invite() }), /already a member/);

console.log("ok");
