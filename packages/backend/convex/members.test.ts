/**
 * Run with: bun packages/backend/convex/members.test.ts
 * Removing a person takes the API keys they made for that workspace with them,
 * and viewers never receive the values saved under test environments, nor the
 * parts of a test's results that can repeat them.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const { ws, other, leaving } = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
  const [owner, leaver, viewer] = [await user("owner"), await user("leaver"), await user("viewer")];
  const ws = await ctx.db.insert("workspaces", { name: "ws", slug: "ws", ownerId: owner });
  const other = await ctx.db.insert("workspaces", { name: "other", slug: "other", ownerId: leaver });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: owner, role: "owner" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: viewer, role: "viewer" });
  await ctx.db.insert("workspaceMembers", { workspaceId: other, userId: leaver, role: "owner" });
  const leaving = await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: leaver, role: "admin" });
  return { ws, other, leaving };
});
const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
const make = (who: string, name: string, workspaceId?: typeof ws) =>
  as(who).mutation(api.apiKeys.create, { name, scopes: ["issues:read"], workspaceId });

await make("leaver", "leaver's, here", ws);
await make("leaver", "leaver's, elsewhere", other);
await make("leaver", "leaver's, account");
await make("owner", "owner's, here", ws);
const names = () => t.run(async (ctx) => (await ctx.db.query("apiKeys").collect()).map((k) => k.name).sort());

const removal = { workspaceId: ws, memberId: leaving };
await assert.rejects(as("viewer").mutation(api.members.remove, removal), /Insufficient permissions/);
assert.equal((await names()).length, 4, "a refused removal deletes no key");
await as("owner").mutation(api.members.remove, removal);
assert.deepEqual(await names(), ["leaver's, account", "leaver's, elsewhere", "owner's, here"]);

await as("owner").mutation(api.environments.create, {
  workspaceId: ws,
  name: "Staging",
  url: "https://staging.example.com",
  variables: [{ key: "TEST_LOGIN", value: "secret" }],
});
const variables = async (who: string) => (await as(who).query(api.environments.list, { workspaceId: ws }))[0]?.variables;
assert.deepEqual(await variables("owner"), [{ key: "TEST_LOGIN", value: "secret" }]);
assert.deepEqual(await variables("viewer"), [{ key: "TEST_LOGIN", value: "" }]);

const testRunId = await t.run(async (ctx) => {
  const [environment] = await ctx.db.query("environments").collect();
  const by = environment!.createdBy;
  const teamId = await ctx.db.insert("teams", { workspaceId: ws, name: "Dev", identifier: "DEV", isPrivate: false, issueCounter: 0 });
  const issueId = await ctx.db.insert("issues", {
    workspaceId: ws, teamId, number: 1, identifier: "WS-1", title: "t", status: "Todo", priority: "none", sortOrder: 1, creatorId: by,
  });
  const run = await ctx.db.insert("testRuns", {
    issueId, workspaceId: ws, environmentId: environment!._id, environmentUrl: environment!.url, environmentName: "Staging",
    status: "failed", triggeredBy: by, totalSteps: 1, passedSteps: 0, failedSteps: 1,
  });
  await ctx.db.insert("testRunSteps", {
    testRunId: run, stepIndex: 0, status: "failed", instruction: "Sign in",
    actions: [{ description: 'Filled #login with "secret"', timestamp: 0 }], errorMessage: 'Expected "secret"',
  });
  return run;
});
const steps = async (who: string) => JSON.stringify(await as(who).query(api.testRuns.getSteps, { testRunId }));
assert.equal((await steps("owner")).split("secret").length, 3);
assert.match(await steps("viewer"), /Sign in/);
assert.doesNotMatch(await steps("viewer"), /secret/);

console.log("members.test.ts: all assertions passed");
process.exit(0);
