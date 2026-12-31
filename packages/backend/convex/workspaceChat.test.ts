/**
 * Run with: bun packages/backend/convex/workspaceChat.test.ts
 * The AI chats: whose they are, what the AI may read for someone, and what is
 * left on screen when an answer fails.
 */

import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { convexTest } from "convex-test";

import { api, components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
// The package's own test helper needs Vite.
const agentDir = join(dirname(Bun.resolveSync("@convex-dev/agent/package.json", import.meta.dir)), "src/component");
const agentModules: Record<string, () => Promise<unknown>> = {};
for (const path of new Bun.Glob("**/*.ts").scanSync(agentDir)) {
  if (!/\.(test|d)\.ts$/.test(path)) agentModules[`./component/${path}`] = () => import(join(agentDir, path));
}
t.registerComponent("agent", (await import(join(agentDir, "schema.ts"))).default, agentModules);
// Scheduled answers would call the model. Each test runs the ones it wants itself.
globalThis.setTimeout = (() => 0) as unknown as typeof setTimeout;
process.env.ANTHROPIC_API_KEY = "";
globalThis.fetch = (async () => new Response("no", { status: 401 })) as unknown as typeof fetch;

const DAY = 86_400_000;
const ids = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name.toLowerCase()}@test.dev`, platformRole: "client" });
  const [ana, ben, vic, stranger] = [await user("Ana"), await user("Ben"), await user("Vic"), await user("Stranger")];
  const ws = await ctx.db.insert("workspaces", { name: "Main", slug: "main", ownerId: ana });
  const far = await ctx.db.insert("workspaces", { name: "Far", slug: "far", ownerId: stranger });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: ana, role: "member" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: ben, role: "member" });
  await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: vic, role: "viewer" });
  await ctx.db.insert("workspaceMembers", { workspaceId: far, userId: stranger, role: "member" });

  const team = async (name: string, isPrivate: boolean) => {
    const id = await ctx.db.insert("teams", { workspaceId: ws, name, identifier: name.toUpperCase(), isPrivate, issueCounter: 9 });
    const states = [["Building", "started", "developer"], ["Testing", "started", "qa"], ["Done", "completed", undefined]] as const;
    for (const [position, [state, type, role]] of states.entries()) {
      await ctx.db.insert("workflowStates", { teamId: id, workspaceId: ws, name: state, color: "#000", type, role, position, isDefault: position === 0 });
    }
    return id;
  };
  const dev = await team("Dev", false);
  const secret = await team("Secret", true);
  await ctx.db.insert("teamMembers", { teamId: secret, userId: ben });
  const project = (name: string, isPrivate: boolean) =>
    ctx.db.insert("projects", { workspaceId: ws, name, status: "in_progress", isPrivate });
  const site = await project("Site", false);
  const merger = await project("Merger", true);

  let number = 0;
  const issue = (teamId: Id<"teams">, title: string, status: string, extra: Partial<Doc<"issues">> = {}) => {
    number += 1;
    return ctx.db.insert("issues", {
      workspaceId: ws, teamId, number, identifier: `M-${number}`, title, status, priority: "none", sortOrder: number, creatorId: ana, ...extra,
    });
  };
  const crew = { developerId: ana, qaId: ben };
  return {
    ana, ben, vic, ws, far,
    login: await issue(dev, "Fix login", "Building", { ...crew, priority: "high", dueDate: Date.now() - 3 * DAY, projectId: site }), // M-1
    export: await issue(dev, "Export report", "Testing", crew), // M-2
    done: await issue(dev, "Old login page", "Done", { ...crew, dueDate: Date.now() - 3 * DAY }), // M-3
    secret: await issue(secret, "Secret login", "Building", crew), // M-4
    merger: await issue(dev, "Merger plan", "Building", { ...crew, projectId: merger }), // M-5
    claimed: await issue(dev, "Claimed", "Building", { agentThreadId: "agent:x" }), // M-6
  };
});
const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
const [ana, ben, stranger] = [as("ana"), as("ben"), as("stranger")];
const page = { paginationOpts: { numItems: 50, cursor: null }, streamArgs: { kind: "list" as const, startOrder: 0 } };

// ─── Whose chat it is ───────────────────────────────────────────────────────

const threadId = await ana.mutation(api.workspaceChat.sendMessage, { workspaceId: ids.ws, prompt: "What is waiting for me?" });
const chats = await ana.query(api.workspaceChat.listThreads, { workspaceId: ids.ws });
assert.deepEqual(chats.map((c) => [c.threadId, c.title]), [[threadId, "What is waiting for me?"]]);
assert.deepEqual(await ben.query(api.workspaceChat.listThreads, { workspaceId: ids.ws }), []);

for (const [who, error] of [[ben, /Chat not found/], [stranger, /Chat not found/], [t, /Not authenticated/]] as const) {
  await assert.rejects(who.query(api.workspaceChat.listMessages, { threadId, ...page }), error);
  await assert.rejects(who.mutation(api.workspaceChat.sendMessage, { workspaceId: ids.ws, threadId, prompt: "hi" }), error);
  await assert.rejects(who.mutation(api.workspaceChat.retryAnswer, { threadId }), error);
  await assert.rejects(who.mutation(api.workspaceChat.deleteThread, { threadId }), error);
}
await assert.rejects(stranger.mutation(api.workspaceChat.sendMessage, { workspaceId: ids.ws, prompt: "hi" }), /Access denied/);

// ─── An answer that fails ───────────────────────────────────────────────────

const last = <T,>(rows: T[]) => rows[rows.length - 1]!;
const shown = async () => (await ana.query(api.workspaceChat.listMessages, { threadId, ...page })).page.map((m) => [m.role, m.status, m.text]);
const question = ["user", "success", "What is waiting for me?"];
assert.deepEqual(await shown(), [question]);
await ana.mutation(api.workspaceChat.retryAnswer, { threadId }); // still being answered: nothing to retry
const [asked] = (await ana.query(api.workspaceChat.listMessages, { threadId, ...page })).page;
const run = { threadId, workspaceId: ids.ws, promptMessageId: asked!.id, userId: ids.ana };

await t.action(internal.workspaceChatActions.generateResponseAsync, run); // the model refuses the key
assert.deepEqual(last(await shown()).slice(0, 2), ["assistant", "failed"]);
await ana.mutation(api.workspaceChat.retryAnswer, { threadId });
assert.deepEqual(await shown(), [question]);

// It can also stop before it says anything at all.
await t.mutation(internal.issueChatQueries.failPendingRun, { threadId, error: "gone" });
assert.deepEqual(await shown(), [question, ["assistant", "failed", ""]]);

// The watchdog leaves a run alone while it may still be going.
await ana.mutation(api.workspaceChat.sendMessage, { workspaceId: ids.ws, threadId, prompt: "And Ben?" });
await t.mutation(internal.issueChatQueries.reapStuckRun, { threadId });
assert.deepEqual(last(await shown()), ["user", "success", "And Ben?"]);

await ana.mutation(api.workspaceChat.deleteThread, { threadId });
assert.deepEqual(await ana.query(api.workspaceChat.listThreads, { workspaceId: ids.ws }), []);
const left = await t.query(components.agent.messages.listMessagesByThreadId, { threadId, order: "asc", paginationOpts: page.paginationOpts });
assert.equal(left.page.length, 0);

// ─── What the AI may read ───────────────────────────────────────────────────

const find = async (userId: Id<"users">, filters: Record<string, unknown>) => {
  const { count, issues } = await t.query(internal.workspaceChatQueries.searchIssues, { workspaceId: ids.ws, userId, ...filters });
  assert.equal(count, issues.length);
  return issues.map((i) => i.identifier).sort();
};
assert.deepEqual(await find(ids.ana, {}), ["M-1", "M-2", "M-6"]); // open ones, without the private team or project
assert.deepEqual(await find(ids.ben, {}), ["M-1", "M-2", "M-4", "M-6"]);
assert.deepEqual(await find(ids.ana, { query: "login" }), ["M-1", "M-3"]);
assert.deepEqual(await find(ids.ana, { whoHasIt: "me" }), ["M-1"]);
assert.deepEqual(await find(ids.ana, { whoHasIt: "ben" }), ["M-2"]);
assert.deepEqual(await find(ids.ana, { priority: "high" }), ["M-1"]);
assert.deepEqual(await find(ids.ana, { overdue: true }), ["M-1"]);
assert.deepEqual(await find(ids.ana, { status: "done" }), ["M-3"]);
assert.deepEqual(await find(ids.ana, { project: "site" }), ["M-1"]);
assert.deepEqual(await find(ids.ana, { project: "Merger" }), []);

const read = (userId: Id<"users">, identifier: string) =>
  t.query(internal.workspaceChatQueries.getIssueByIdentifier, { workspaceId: ids.ws, userId, identifier });
assert.equal((await read(ids.ana, "m-2"))!.whoHasIt, "Ben");
assert.equal(await read(ids.ana, "M-4"), null);
assert.equal((await read(ids.ben, "M-4"))!.title, "Secret login");
assert.equal(await t.query(internal.workspaceChatQueries.getProjectByName, { workspaceId: ids.ws, userId: ids.ana, projectName: "merger" }), null);
const overview = await t.query(internal.workspaceChatQueries.getWorkspaceOverview, { workspaceId: ids.ws, userId: ids.ana });
assert.deepEqual(overview.teams.map((team) => [team.name, team.openIssuesByStatus]), [["Dev", { Building: 2, Testing: 1 }]]);
assert.deepEqual(overview.projects.map((p) => p.name), ["Site"]);
// The code is for members, not for people who may only look.
await t.run((ctx) =>
  ctx.db.insert("githubRepositories", {
    workspaceId: ids.ws, githubId: 1, owner: "acme", name: "web", fullName: "acme/web", defaultBranch: "main", isPrivate: true, url: "https://github.com/acme/web", addedBy: ids.ana, addedAt: 0,
  }),
);
for (const [userId, repos] of [[ids.ana, ["acme/web"]], [ids.vic, []]] as const) {
  const { connectedRepos } = await t.query(internal.workspaceChatQueries.getWorkspaceOverview, { workspaceId: ids.ws, userId });
  assert.deepEqual(connectedRepos.map((r) => r.fullName), repos);
}
await assert.rejects(t.query(internal.workspaceChatQueries.getWorkspaceOverview, { workspaceId: ids.far, userId: ids.ana }), /Access denied/);

// A search says so when it could not go through every title that matches.
const search = (query: string) => t.query(internal.workspaceChatQueries.searchIssues, { workspaceId: ids.ws, userId: ids.ana, query });
assert.equal((await search("login")).note, undefined);
await t.run(async (ctx) => {
  const { _id, _creationTime, ...login } = (await ctx.db.get(ids.login))!;
  for (let i = 0; i < 501; i++) await ctx.db.insert("issues", { ...login, title: "Payment" });
});
const many = await search("payment");
assert.deepEqual([many.count, many.issues.length], [500, 25]);
assert.match(many.note!, /can be more/);

// ─── The chat on an issue ───────────────────────────────────────────────────

const chat = await ben.mutation(api.issueChatQueries.sendMessage, { issueId: ids.secret, prompt: "Plan this" });
const onSecret = { issueId: ids.secret, threadId: chat.threadId, ...page };
assert.equal((await ben.query(api.issueChatQueries.listMessages, onSecret)).page.length, 1);
await assert.rejects(ana.query(api.issueChatQueries.listMessages, onSecret), /Issue not found/);
await assert.rejects(ana.query(api.issueChatQueries.listMessages, { ...onSecret, issueId: ids.login }), /Chat not found/);
await assert.rejects(ana.mutation(api.issueChatQueries.sendMessage, { issueId: ids.secret, prompt: "hi" }), /Issue not found/);
// Nobody can point an issue they can see at a chat they can't.
await assert.rejects(t.mutation(internal.api.internal.updateIssue, { issueId: ids.login, agentThreadId: chat.threadId, actorId: ids.ana }), /claim token/);
await assert.rejects(ana.query(api.issueChatQueries.listMessages, { ...onSecret, issueId: ids.login }), /Chat not found/);
// An automation's claim on an issue stays as it is.
await assert.rejects(ana.mutation(api.issueChatQueries.sendMessage, { issueId: ids.claimed, prompt: "hi" }), /automation/);
assert.equal((await t.run((ctx) => ctx.db.get(ids.claimed)))!.agentThreadId, "agent:x");

console.log("workspaceChat.test.ts: all assertions passed");
process.exit(0);
