/**
 * Run with: bun packages/backend/convex/apiRoles.test.ts
 * A key does no more than its owner may do today: viewers only read, and a key
 * is worth nothing once its owner left the workspace. Over MCP and REST alike.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import { EXTENSION_TOOLS } from "./extensions/mcp";
import { MCP_TOOLS } from "./mcp/tools";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const userId = await ctx.db.insert("users", { name: "asha", email: "asha@test.dev", platformRole: "client" });
  const ws = await ctx.db.insert("workspaces", { name: "ws", slug: "ws", ownerId: userId, prefix: "WS", issueCounter: 1 });
  // They stay in this one throughout: a key bound to the first must not show it.
  const other = await ctx.db.insert("workspaces", { name: "other", slug: "other", ownerId: userId });
  await ctx.db.insert("workspaceMembers", { workspaceId: other, userId, role: "owner" });
  const membership = await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId, role: "admin" });
  const team = await ctx.db.insert("teams", { workspaceId: ws, name: "Dev", identifier: "DEV", isPrivate: false, issueCounter: 0 });
  await ctx.db.insert("workflowStates", { teamId: team, workspaceId: ws, name: "Todo", color: "#000", type: "unstarted", position: 0, isDefault: true });
  const issue = await ctx.db.insert("issues", {
    workspaceId: ws, teamId: team, number: 1, identifier: "WS-1", title: "first", status: "Todo", priority: "none", sortOrder: 1, creatorId: userId,
  });
  const project = await ctx.db.insert("projects", { workspaceId: ws, name: "p", status: "planned", isPrivate: false });
  const milestone = await ctx.db.insert("milestones", { workspaceId: ws, projectId: project, name: "m", sortOrder: 1 });
  const cycle = await ctx.db.insert("cycles", { workspaceId: ws, name: "c", status: "draft", startDate: 0, endDate: 1, creatorId: userId });
  const label = await ctx.db.insert("labels", { workspaceId: ws, name: "l", color: "#000" });
  const comment = await ctx.db.insert("comments", { issueId: issue, workspaceId: ws, authorId: userId, body: "hi" });
  const attachment = await ctx.db.insert("attachments", { issueId: issue, workspaceId: ws, type: "link", name: "a", url: "https://example.com", createdBy: userId });
  return { userId, ws, membership, team, issue, project, milestone, cycle, label, comment, attachment };
});

const makeKey = async (workspaceId?: typeof ids.ws) =>
  (await t.withIdentity({ email: "asha@test.dev" }).mutation(api.apiKeys.create, { name: "k", scopes: ["*"], workspaceId })).key;
const keys = { bound: await makeKey(ids.ws), account: await makeKey() };

/** What a tool answers; `where` says how the call names its issue and workspace. */
async function call(key: string, name: string, where: Record<string, unknown> = {}) {
  const res = await t.fetch("/mcp", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name,
        arguments: {
          workspace_id: ids.ws, issue_id: ids.issue, project_id: ids.project, milestone_id: ids.milestone, cycle_id: ids.cycle, team_id: ids.team,
          target_team_id: ids.team, label_id: ids.label, comment_id: ids.comment, attachment_id: ids.attachment, issue_ids: [ids.issue],
          title: "t", name: "n", body: "b", query: "first", color: "#111", url: "https://example.com/x", ...where,
        },
      },
    }),
  });
  const { result } = await res.json();
  return { refused: Boolean(result.isError), text: result.content[0].text as string };
}
const rest = async (method: string, path: string, body?: object) =>
  (
    await t.fetch(`/api/v1/workspaces/${ids.ws}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${keys.bound}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    })
  ).status;
/** Everything a tool could change, without the keys' own "last used". */
const everything = () =>
  t.run(async (ctx) => {
    const tables = ["issues", "projects", "milestones", "cycles", "labels", "comments", "attachments", "uploadLinks", "activities"] as const;
    return JSON.stringify(await Promise.all(tables.map((table) => ctx.db.query(table).collect())));
  });

const tools = MCP_TOOLS.filter((tool) => !EXTENSION_TOOLS.includes(tool)).map((tool) => tool.name);
const reads = tools.filter((name) => /^(get|list|search)_/.test(name));
const writes = tools.filter((name) => !reads.includes(name));
assert.ok(reads.length > 8 && writes.length > 15);
const howIssuesAreNamed = [{}, { issue_id: "WS-1" }, { issue_id: "WS-1", workspace_id: undefined }];

await t.run((ctx) => ctx.db.patch(ids.membership, { role: "viewer" }));
const before = await everything();
for (const key of Object.values(keys)) {
  for (const name of reads) assert.equal((await call(key, name)).refused, false, `a viewer may ${name}`);
  for (const name of writes) {
    const { refused, text } = await call(key, name);
    assert.ok(refused && /requires "member" role/.test(text), `a viewer may not ${name}: ${text}`);
  }
  for (const where of howIssuesAreNamed) {
    assert.equal((await call(key, "get_issue", where)).refused, false);
    assert.match((await call(key, "update_issue", where)).text, /requires "member" role/);
  }
}
assert.equal(await rest("GET", "issues"), 200);
assert.equal(await rest("POST", "issues", { teamId: ids.team, title: "t" }), 403);
assert.equal(await rest("PATCH", `issues/${ids.issue}`, { title: "t" }), 403);
assert.equal(await rest("DELETE", `issues/${ids.issue}`), 403);
assert.equal(await rest("POST", "projects", { name: "t" }), 403);
assert.equal(await rest("POST", "labels", { name: "t", color: "#111" }), 403);
const comment = { issueId: ids.issue, workspaceId: ids.ws, authorId: ids.userId, body: "late" };
await assert.rejects(t.mutation(internal.api.internal.addComment, comment), /requires "member" role/, "checked again with the write: media can take a while to fetch");
await assert.rejects(
  t.mutation(internal.api.internal.createIssue, { workspaceId: ids.ws, teamId: ids.team, title: "late", creatorId: ids.userId }),
  /requires "member" role/,
);
await assert.rejects(
  t.mutation(internal.api.internal.addIssuesToCycle, { cycleId: ids.cycle, issueIds: [ids.issue], userId: ids.userId }),
  /requires "member" role/,
);
assert.equal(await everything(), before, "none of it changed anything");

const listed = async (key: string) => JSON.parse((await call(key, "list_workspaces")).text).map((ws: { slug: string }) => ws.slug);
assert.deepEqual(await listed(keys.bound), ["ws"], "a workspace's key doesn't tell which others its owner is in");
assert.deepEqual((await listed(keys.account)).sort(), ["other", "ws"]);

await t.run((ctx) => ctx.db.patch(ids.membership, { role: "member" }));
for (const key of Object.values(keys)) assert.equal((await call(key, "update_issue", { issue_id: "WS-1", title: "by a member" })).refused, false);
assert.equal(await rest("PATCH", `issues/${ids.issue}`, { title: "by REST" }), 200);

await t.run((ctx) => ctx.db.delete(ids.membership));
for (const key of Object.values(keys)) {
  for (const name of tools.filter((name) => name !== "list_workspaces")) assert.ok((await call(key, name)).refused, `someone who left may not ${name}`);
  for (const where of howIssuesAreNamed) assert.ok((await call(key, "get_issue", where)).refused);
}
assert.ok((await call(keys.bound, "list_workspaces")).refused);
assert.deepEqual(await listed(keys.account), ["other"]);
await assert.rejects(t.mutation(internal.api.internal.addComment, comment), /requires "member" role/);
for (const path of ["issues", "projects", "teams", "labels", "members", `issues/${ids.issue}`]) assert.equal(await rest("GET", path), 403, path);

// A workspace key uses the owner's effective role even without a membership.
// Account credentials still need a membership, including for staff.
const role = () => t.query(internal.api.internal.workspaceRole, { userId: ids.userId, workspaceId: ids.ws });
for (const platformRole of ["staff", "superadmin"] as const) {
  await t.run((ctx) => ctx.db.patch(ids.userId, { platformRole }));
  const effective = platformRole === "staff" ? "admin" : "owner";
  assert.equal(await role(), effective);
  const bound = await makeKey(ids.ws);
  assert.deepEqual(JSON.parse((await call(bound, "list_workspaces")).text), [
    { _id: ids.ws, name: "ws", slug: "ws", role: effective },
  ]);
  assert.equal((await call(bound, "list_issues", { workspace_id: "ws" })).refused, false);
  assert.ok((await call(bound, "list_issues", { workspace_id: "other" })).refused);
  assert.deepEqual(await listed(keys.account), ["other"]);
  assert.ok((await call(keys.account, "list_issues")).refused);
}
await t.run((ctx) => ctx.db.delete(ids.ws));
assert.equal(await role(), null);
assert.ok((await call(keys.bound, "list_workspaces")).refused);

console.log("apiRoles.test.ts: all assertions passed");
process.exit(0);
