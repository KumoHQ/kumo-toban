/**
 * Run with: bun packages/backend/convex/apiPrivate.test.ts
 * A key reaches only the private Teams and Projects its owner can see in the
 * app, and does only what their role may do there. Over MCP and REST alike.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { EXTENSION_TOOLS } from "./extensions/mcp";
import { MCP_TOOLS } from "./mcp/tools";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
// Everything asha must not see has "hidden" in its name.
const ids = await t.run(async (ctx) => {
  const boss = await ctx.db.insert("users", { name: "boss", email: "boss@test.dev", platformRole: "client" });
  const asha = await ctx.db.insert("users", { name: "asha", email: "asha@test.dev", platformRole: "client" });
  const ws = await ctx.db.insert("workspaces", { name: "ws", slug: "ws", ownerId: boss, prefix: "WS", issueCounter: 9 });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: boss, role: "owner" });
  const membership = await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: asha, role: "admin" });
  const team = async (name: string, isPrivate: boolean) => {
    const id = await ctx.db.insert("teams", { workspaceId: ws, name, identifier: name.slice(0, 3).toUpperCase(), isPrivate, issueCounter: 0 });
    await ctx.db.insert("workflowStates", { teamId: id, workspaceId: ws, name: "Todo", color: "#000", type: "unstarted", position: 0, isDefault: true });
    return id;
  };
  const openTeam = await team("open team", false);
  const otherTeam = await team("other team", false);
  const hiddenTeam = await team("hidden team", true);
  const openProject = await ctx.db.insert("projects", { workspaceId: ws, name: "open project", status: "planned", isPrivate: false });
  const hiddenProject = await ctx.db.insert("projects", { workspaceId: ws, name: "hidden project", status: "planned", isPrivate: true });
  const openMilestone = await ctx.db.insert("milestones", { workspaceId: ws, projectId: openProject, name: "open milestone", sortOrder: 1 });
  const hiddenMilestone = await ctx.db.insert("milestones", { workspaceId: ws, projectId: hiddenProject, name: "hidden milestone", sortOrder: 1 });
  const issue = (number: number, title: string, teamId: Id<"teams">, projectId?: Id<"projects">) =>
    ctx.db.insert("issues", {
      workspaceId: ws, teamId, projectId, number, identifier: `WS-${number}`, title: `${title} thing`, status: "Todo", priority: "none", sortOrder: number, creatorId: boss,
    });
  // The hidden ones sort first, so a limit applied before the check would return nothing.
  const inTeam = await issue(1, "hidden", hiddenTeam, openProject);
  const inProject = await issue(2, "hidden", openTeam, hiddenProject);
  const open = await issue(3, "open", openTeam, openProject);
  // Moved out of sight after they were linked to it.
  await ctx.db.patch(open, { parentIssueId: inProject });
  await ctx.db.patch(inTeam, { parentIssueId: open, milestoneId: openMilestone });
  await ctx.db.insert("issueRelations", { issueId: open, relatedIssueId: inTeam, type: "related", workspaceId: ws });
  const cycle = await ctx.db.insert("cycles", { workspaceId: ws, name: "cycle", status: "draft", startDate: 0, endDate: 1, creatorId: boss });
  const label = await ctx.db.insert("labels", { workspaceId: ws, name: "label", color: "#000" });
  const hiddenLabel = await ctx.db.insert("labels", { workspaceId: ws, teamId: hiddenTeam, name: "hidden label", color: "#000" });
  const elsewhere = await ctx.db.insert("workspaces", { name: "elsewhere", slug: "elsewhere", ownerId: boss });
  const elsewhereTeam = await ctx.db.insert("teams", { workspaceId: elsewhere, name: "elsewhere", identifier: "ELS", isPrivate: false, issueCounter: 0 });
  await ctx.db.insert("labels", { workspaceId: elsewhere, teamId: elsewhereTeam, name: "elsewhere", color: "#000" });
  // Asha's own, from when they could still see it.
  const comment = await ctx.db.insert("comments", { issueId: inTeam, workspaceId: ws, authorId: asha, body: "hidden comment" });
  const attachment = await ctx.db.insert("attachments", { issueId: inTeam, workspaceId: ws, type: "link", name: "hidden file", url: "https://example.com", createdBy: asha });
  return {
    boss, asha, ws, membership, openTeam, otherTeam, hiddenTeam, openProject, hiddenProject, openMilestone, hiddenMilestone, inTeam, inProject, open, cycle, label, hiddenLabel, comment,
    attachment, elsewhere, elsewhereTeam,
  };
});

const makeKey = async (workspaceId?: Id<"workspaces">) =>
  (await t.withIdentity({ email: "asha@test.dev" }).mutation(api.apiKeys.create, { name: "k", scopes: ["*"], workspaceId })).key;
// Only an admin can make a workspace's key, but the key stays theirs when they become a member.
const keys = { bound: await makeKey(ids.ws), account: await makeKey() };
await t.run((ctx) => ctx.db.patch(ids.membership, { role: "member" }));

async function call(key: string, name: string, args: Record<string, unknown>) {
  const res = await t.fetch("/mcp", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { workspace_id: ids.ws, ...args } } }),
  });
  const { result } = await res.json();
  return { refused: Boolean(result.isError), text: result.content[0].text as string };
}
async function rest(method: string, path: string, body?: object) {
  const res = await t.fetch(`/api/v1/workspaces/${ids.ws}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${keys.bound}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, text: await res.text() };
}
const everything = () =>
  t.run(async (ctx) => {
    const tables = ["issues", "projects", "milestones", "cycles", "labels", "comments", "attachments", "uploadLinks", "activities"] as const;
    return JSON.stringify(await Promise.all(tables.map((table) => ctx.db.query(table).collect())));
  });

// ─── Someone who isn't in them ──────────────────────────────────────────────

const pointedAtHidden = {
  team_id: ids.hiddenTeam, target_team_id: ids.hiddenTeam, project_id: ids.hiddenProject, milestone_id: ids.hiddenMilestone, comment_id: ids.comment,
  attachment_id: ids.attachment, cycle_id: ids.cycle, label_id: ids.hiddenLabel, title: "t", name: "n", body: "b", query: "thing", color: "#111", url: "https://example.com/x",
};
const namesOfHidden = [ids.inTeam, ids.inProject, "WS-1", "ws-2"];
const tools = MCP_TOOLS.filter((tool) => !EXTENSION_TOOLS.includes(tool)).map((tool) => tool.name);
const before = await everything();
for (const key of Object.values(keys)) {
  for (const issue_id of namesOfHidden) {
    for (const name of tools) {
      const { refused, text } = await call(key, name, { ...pointedAtHidden, issue_id, issue_ids: [issue_id] });
      assert.doesNotMatch(text, /hidden/i, `${name} shows nothing of it`);
      const own = /_comment$/.test(name) && name !== "add_comment" ? "Comment" : name === "remove_attachment" ? "Attachment" : null;
      if (own) assert.equal(text, `${own} not found`, "the same answer as for one that doesn't exist");
      if (!/^(list|search)_|^add_issues_to_cycle$/.test(name) || name === "list_comments") assert.ok(refused, `${name}: ${text}`);
    }
    // As an account key does it, naming no workspace.
    assert.match((await call(key, "get_issue", { issue_id, workspace_id: undefined })).text, /not found/);
  }
  const cycle = JSON.parse((await call(key, "add_issues_to_cycle", { cycle_id: ids.cycle, issue_ids: [ids.inTeam, ids.inProject] })).text);
  assert.deepEqual(cycle, { added: 0, skipped: [ids.inTeam, ids.inProject] });
  const milestone = JSON.parse((await call(key, "add_issues_to_milestone", { milestone_id: ids.openMilestone, issue_ids: ["WS-1"] })).text);
  assert.equal(milestone.added, 0);

  // Nor can an issue they do see be put there, or under one.
  const refusals = [
    ["create_issue", { team_id: ids.hiddenTeam, title: "t" }, /Team not found/],
    ["create_issue", { team_id: ids.openTeam, title: "t", project_id: ids.hiddenProject }, /Project not found/],
    ["create_issue", { team_id: ids.openTeam, title: "t", milestone_id: ids.hiddenMilestone }, /Milestone not found/],
    ["create_issue", { team_id: ids.openTeam, title: "t", parent_issue_id: ids.inTeam }, /Parent issue not found/],
    ["update_issue", { issue_id: "WS-3", project_id: ids.hiddenProject }, /Project not found/],
    ["update_issue", { issue_id: "WS-3", milestone_id: ids.hiddenMilestone }, /Milestone not found/],
    ["update_issue", { issue_id: "WS-3", parent_issue_id: ids.inProject }, /Parent issue not found/],
    ["move_issue_to_team", { issue_id: "WS-3", target_team_id: ids.hiddenTeam }, /Target team not found/],
    ["create_label", { name: "n", color: "#111", team_id: ids.hiddenTeam }, /Team not found/],
  ] as const;
  for (const [name, args, why] of refusals) {
    const { refused, text } = await call(key, name, args);
    assert.ok(refused && why.test(text) && !/hidden/i.test(text), `${name} ${why}: ${text}`);
  }

  const read = async (name: string, args = {}) => JSON.parse((await call(key, name, args)).text);
  const only = (rows: { _id: string }[], expected: string[], what: string) => assert.deepEqual(rows.map((row) => row._id), expected, what);
  only(await read("list_issues", { limit: 1 }), [ids.open], "the limit counts what they can see");
  only(await read("search_issues", { query: "thing", limit: 1 }), [ids.open], "and so does the search's");
  only(await read("list_labels", { team_id: ids.elsewhereTeam }), [], "nor another workspace's labels");
  only(await read("list_labels"), [ids.label], "nor a private Team's");
  only(await read("list_teams"), [ids.openTeam, ids.otherTeam], "list_teams");
  const projects = await read("list_projects");
  only(projects, [ids.openProject], "list_projects");
  assert.equal(projects[0].issueCount, 1, "a project's numbers leave out what they can't see");
  assert.equal((await read("get_project", { project_id: ids.openProject })).issueStats.total, 1);
  const context = await read("get_issue_context", { issue_id: "WS-3" });
  assert.deepEqual(context.linkedIssues, []);
  const issue = await read("get_issue", { issue_id: "WS-3" });
  for (const seen of [context.issue, issue, (await read("list_issues"))[0]]) assert.equal(seen.parentIssueId, undefined, "nor its parent's ID");
  assert.equal(issue.subIssueCount, 0);
}

const hiddenPaths = [`issues/${ids.inTeam}`, `issues/${ids.inProject}`, `projects/${ids.hiddenProject}`, `teams/${ids.hiddenTeam}`];
for (const path of hiddenPaths) {
  assert.equal((await rest("GET", path)).status, 404, path);
  if (!path.startsWith("teams")) assert.equal((await rest("PATCH", path, { title: "t", name: "t" })).status, 404, path);
  if (path.startsWith("issues")) assert.equal((await rest("DELETE", path)).status, 404, path);
}
for (const path of ["issues", `issues?teamId=${ids.hiddenTeam}`, `issues?projectId=${ids.hiddenProject}`, "projects", "teams", "labels", `labels?teamId=${ids.hiddenTeam}`]) {
  const { status, text } = await rest("GET", path);
  assert.equal(status, 200, path);
  assert.doesNotMatch(text, /hidden/i, path);
}
assert.equal((await rest("POST", "issues", { teamId: ids.hiddenTeam, title: "t" })).status, 404);
assert.equal((await rest("POST", "labels", { teamId: ids.hiddenTeam, name: "n", color: "#111" })).status, 404);

// The writes check again themselves, so losing access just before one counts.
for (const issueId of [ids.inTeam, ids.inProject]) {
  await assert.rejects(t.mutation(internal.api.internal.updateIssue, { issueId, actorId: ids.asha, title: "t" }), /Issue not found/);
  await assert.rejects(t.mutation(internal.api.internal.deleteIssue, { issueId, userId: ids.asha }), /Issue not found/);
  await assert.rejects(t.mutation(internal.api.internal.moveIssueToTeam, { issueId, actorId: ids.asha, targetTeamId: ids.otherTeam }), /Issue not found/);
}
await assert.rejects(t.mutation(internal.api.internal.updateProject, { projectId: ids.hiddenProject, userId: ids.asha, name: "t" }), /Project not found/);

// ─── What only admins do ────────────────────────────────────────────────────

const adminOnly = [
  ["create_project", { name: "new" }, /requires "admin" role/],
  ["delete_label", { label_id: ids.label }, /requires "admin" role/],
  ["update_project", { project_id: ids.openProject, name: "renamed" }, /only the project lead/],
  ["delete_issue", { issue_id: "WS-3" }, /only admins or the issue's creator/],
] as const;
for (const key of Object.values(keys)) {
  for (const [name, args, why] of adminOnly) {
    const { refused, text } = await call(key, name, args);
    assert.ok(refused && why.test(text), `a member may not ${name}: ${text}`);
  }
}
assert.equal((await rest("POST", "projects", { name: "new" })).status, 403);
assert.equal((await rest("DELETE", `issues/${ids.open}`)).status, 403);
assert.equal((await rest("PATCH", `projects/${ids.openProject}`, { name: "renamed" })).status, 403);
assert.equal(await everything(), before, "none of it changed anything");
const own = JSON.parse((await call(keys.bound, "create_issue", { team_id: ids.openTeam, title: "own" })).text);
assert.equal((await call(keys.bound, "delete_issue", { issue_id: own.identifier })).refused, false, "a member deletes an issue they created");

// It counts only the issues they can see, but takes the milestone off all of them.
const doomed = await t.run(async (ctx) => {
  const id = await ctx.db.insert("milestones", { workspaceId: ids.ws, projectId: ids.openProject, name: "doomed", sortOrder: 2 });
  for (const issueId of [ids.open, ids.inTeam]) await ctx.db.patch(issueId, { milestoneId: id });
  return id;
});
assert.deepEqual(JSON.parse((await call(keys.bound, "delete_milestone", { milestone_id: doomed })).text), { unlinkedIssues: 1 });
assert.equal((await t.run((ctx) => ctx.db.get(ids.inTeam)))!.milestoneId, undefined);

// Two workspaces can share an old identifier. One they can't see doesn't count, and nothing says it is there.
const twin = await t.run(async (ctx) => {
  await ctx.db.insert("workspaceMembers", { workspaceId: ids.elsewhere, userId: ids.asha, role: "member" });
  return await ctx.db.insert("issues", {
    workspaceId: ids.elsewhere, teamId: ids.elsewhereTeam, number: 2, identifier: "WS-2", title: "twin", status: "Todo", priority: "none", sortOrder: 1, creatorId: ids.boss,
  });
});
const byIdentifier = () => call(keys.account, "get_issue", { issue_id: "WS-2", workspace_id: undefined });
assert.equal(JSON.parse((await byIdentifier()).text)._id, twin);

await t.run((ctx) => ctx.db.patch(ids.openProject, { leadId: ids.asha }));
assert.equal((await call(keys.bound, "update_project", { project_id: ids.openProject, name: "renamed" })).refused, false, "its lead may");
assert.equal((await rest("PATCH", `projects/${ids.openProject}`, { name: "renamed again" })).status, 200);

// ─── Someone who is in them, and an admin ───────────────────────────────────

const seesAll = async (key: string) => {
  for (const issue_id of namesOfHidden) assert.match((await call(key, "get_issue", { issue_id })).text, /hidden thing/);
  assert.equal(JSON.parse((await call(key, "list_issues", {})).text).length, 3);
  assert.equal(JSON.parse((await call(key, "search_issues", { query: "thing" })).text).length, 3);
  assert.equal(JSON.parse((await call(key, "list_teams", {})).text).length, 3);
  assert.equal((await call(key, "update_label", { label_id: ids.hiddenLabel, name: "hidden label" })).refused, false);
  assert.equal(JSON.parse((await call(key, "list_projects", {})).text).length, 2);
  assert.equal((await call(key, "get_team", { team_id: ids.hiddenTeam })).refused, false);
  assert.match((await call(key, "get_project", { project_id: ids.hiddenProject })).text, /hidden milestone/);
  const context = JSON.parse((await call(key, "get_issue_context", { issue_id: "WS-3" })).text);
  assert.equal(context.linkedIssues.length, 1);
  assert.equal(context.issue.parentIssueId, ids.inProject);
  assert.equal(JSON.parse((await call(key, "get_issue", { issue_id: "WS-3" })).text).subIssueCount, 1);
  assert.equal((await call(key, "update_issue", { issue_id: "WS-1", title: "hidden thing" })).refused, false);
  assert.equal((await call(key, "update_milestone", { milestone_id: ids.hiddenMilestone, name: "hidden milestone" })).refused, false);
  assert.equal((await call(key, "update_comment", { comment_id: ids.comment, body: "edited" })).refused, false);
};
const added = await t.run(async (ctx) => [
  await ctx.db.insert("teamMembers", { teamId: ids.hiddenTeam, userId: ids.asha }),
  await ctx.db.insert("projectMembers", { projectId: ids.hiddenProject, userId: ids.asha }),
]);
for (const key of Object.values(keys)) await seesAll(key);
assert.match((await byIdentifier()).text, /exists in multiple workspaces/, "once they can see both, they have to say which");
for (const path of hiddenPaths) assert.equal((await rest("GET", path)).status, 200, path);

await t.run(async (ctx) => {
  for (const id of added) await ctx.db.delete(id);
  await ctx.db.patch(ids.membership, { role: "admin" });
});
for (const key of Object.values(keys)) await seesAll(key);
assert.equal((await call(keys.bound, "move_issue_to_team", { issue_id: "WS-3", target_team_id: ids.hiddenTeam })).refused, false);
for (const [name, args] of adminOnly) assert.equal((await call(keys.account, name, args)).refused, false, `an admin may ${name}`);
assert.equal((await call(keys.bound, "remove_attachment", { attachment_id: ids.attachment })).refused, false);
assert.equal((await rest("DELETE", `issues/${ids.inTeam}`)).status, 204);

console.log("apiPrivate.test.ts: all assertions passed");
process.exit(0);
