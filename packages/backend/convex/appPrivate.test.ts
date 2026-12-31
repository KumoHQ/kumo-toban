/**
 * Run with: bun packages/backend/convex/appPrivate.test.ts
 * Calls every public query and mutation as a member who isn't in a private Team
 * or Project: none may show what is in there or change it. An admin's calls,
 * with the same arguments, are the check that they would have.
 */

import assert from "node:assert/strict";
import { makeFunctionReference } from "convex/server";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

// What a mutation schedules (emails, pushes, test runs) isn't part of this.
globalThis.setTimeout = (() => 0) as unknown as typeof setTimeout;

/** Everything a member who isn't in the private Team or Project must not see has "hidden" in it. */
async function setup(role: "viewer" | "member" | "admin") {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const boss = await ctx.db.insert("users", { name: "boss", email: "boss@test.dev", platformRole: "client" });
    const asha = await ctx.db.insert("users", { name: "asha", email: "asha@test.dev", platformRole: "client" });
    const ws = await ctx.db.insert("workspaces", { name: "ws", slug: "ws", ownerId: boss, prefix: "WS", issueCounter: 9 });
    await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: boss, role: "owner" });
    await ctx.db.insert("workspaceMembers", { workspaceId: ws, userId: asha, role });
    const team = async (name: string, isPrivate: boolean) => {
      const teams = await ctx.db.insert("teams", { workspaceId: ws, name, identifier: name.toUpperCase(), isPrivate, issueCounter: 0 });
      const workflowStates = await ctx.db.insert("workflowStates", {
        teamId: teams, workspaceId: ws, name: `${name} todo`, color: "#000", type: "unstarted", position: 0, isDefault: true,
      });
      const views = await ctx.db.insert("views", {
        workspaceId: ws, teamId: teams, creatorId: boss, name, color: "#000", isShared: true, sortOrder: 0,
        filters: { status: [], priority: [], assigneeId: [], labelId: [] }, groupBy: "status", sortBy: "priority",
      });
      return { teams, workflowStates, views, labels: await ctx.db.insert("labels", { workspaceId: ws, teamId: teams, name, color: "#000" }) };
    };
    const openTeam = await team("open", false);
    const otherTeam = await team("other", false);
    const hiddenTeam = await team("hidden", true);
    const project = async (name: string, isPrivate: boolean) => {
      const projects = await ctx.db.insert("projects", { workspaceId: ws, name, status: "planned", isPrivate, leadId: isPrivate ? boss : asha });
      return { projects, milestones: await ctx.db.insert("milestones", { workspaceId: ws, projectId: projects, name, sortOrder: 1 }) };
    };
    const openProject = await project("open", false);
    const hiddenProject = await project("hidden", true);
    const cycles = await ctx.db.insert("cycles", { workspaceId: ws, name: "cycle", status: "active", startDate: 0, endDate: 1, creatorId: boss });
    const environments = await ctx.db.insert("environments", { workspaceId: ws, name: "env", url: "https://example.com", variables: [], createdBy: boss, sortOrder: 0 });

    const issue = (number: number, name: string, teamId: Id<"teams">, projectId: Id<"projects">, milestoneId: Id<"milestones">) =>
      ctx.db.insert("issues", {
        workspaceId: ws, teamId, projectId, milestoneId, cycleId: cycles, number, identifier: `${name.toUpperCase()}-${number}`, title: `${name} thing`, status: "todo", priority: "none", sortOrder: number,
        creatorId: asha, developerId: asha, dueDate: 1,
      });
    /** One of everything on an issue: asha's own, from when they could still see it. */
    const on = async (issues: Id<"issues">, relatedIssueId: Id<"issues">, name: string) => {
      const own = { issueId: issues, workspaceId: ws };
      await ctx.db.insert("activities", { ...own, actorId: asha, type: "updated", field: "title", oldValue: name, newValue: name });
      const testRuns = await ctx.db.insert("testRuns", {
        ...own, environmentId: environments, environmentUrl: "u", environmentName: name, status: "passed", triggeredBy: asha, totalSteps: 1, passedSteps: 1, failedSteps: 0,
      });
      await ctx.db.insert("testRunSteps", { testRunId: testRuns, stepIndex: 0, instruction: name, status: "passed" });
      return {
        issues,
        testRuns,
        checklists: await ctx.db.insert("checklists", { ...own, name, items: [{ id: "x", text: name, completed: false }], sortOrder: 1 }),
        comments: await ctx.db.insert("comments", { ...own, authorId: asha, body: name }),
        attachments: await ctx.db.insert("attachments", { ...own, type: "link", name, url: "https://example.com", createdBy: asha }),
        issueRelations: await ctx.db.insert("issueRelations", { ...own, relatedIssueId, type: "related" }),
        notifications: await ctx.db.insert("notifications", { userId: asha, workspaceId: ws, type: "commented", issueId: issues, actorId: boss, read: false }),
      };
    };
    const open = await issue(1, "open", openTeam.teams, openProject.projects, openProject.milestones);
    // One is hidden by its Team, in a Project everyone sees; the other by its Project, in a Team everyone sees.
    const inTeam = await on(await issue(2, "hidden", hiddenTeam.teams, openProject.projects, openProject.milestones), open, "hidden");
    const inProject = await on(await issue(3, "hidden", openTeam.teams, hiddenProject.projects, hiddenProject.milestones), open, "hidden");
    // The open one hangs between them.
    await ctx.db.patch(open, { parentIssueId: inTeam.issues });
    await ctx.db.patch(inProject.issues, { parentIssueId: open });
    // And it has been in them.
    const was = { issueId: open, workspaceId: ws, actorId: boss };
    await ctx.db.insert("activities", { ...was, type: "moved", oldValue: "hidden · hers", newValue: "open · todo", fromTeamId: hiddenTeam.teams });
    await ctx.db.insert("activities", { ...was, type: "updated", field: "projectId", oldValue: "hidden, as it was called", newValue: "open" });
    await ctx.db.insert("activities", { ...was, type: "updated", field: "milestoneId", oldValue: "hidden", newValue: "open" });
    await ctx.db.insert("activities", { ...was, type: "updated", field: "parent issue", oldValue: "OPEN-1", newValue: "HIDDEN-2" });

    const everyone = { users: asha, workspaces: ws, cycles, environments };
    return {
      ws, boss, asha, openTeam, otherTeam, hiddenTeam, openProject, hiddenProject, inTeam, inProject,
      hidden: [...Object.values({ ...hiddenTeam, ...hiddenProject, ...inTeam }), ...Object.values(inProject)] as string[],
      /** What a call names, by table and by the name of a text argument. */
      calls: {
        "in the Team": { ...everyone, ...openProject, ...hiddenTeam, ...inTeam, identifier: "HIDDEN-2" },
        "in the Project": { ...everyone, ...hiddenProject, ...openTeam, ...inProject, identifier: "HIDDEN-3" },
        "around them": { ...everyone, ...openProject, ...openTeam, ...(await on(open, inTeam.issues, "open")), identifier: "OPEN-1" },
      } as Record<string, Record<string, string>>,
    };
  });
  return {
    ids,
    as: t.withIdentity({ email: "asha@test.dev" }),
    t,
    /** The rows that are hidden or point at something hidden. */
    hiddenRows: () =>
      t.run(async (ctx) => {
        const rows: string[] = [];
        for (const table of Object.keys(schema.tables)) {
          if (table === "notifications") continue; // asha's own to mark as read
          for (const row of await ctx.db.query(table as "issues").collect()) {
            const text = JSON.stringify(row);
            if (ids.hidden.some((id) => text.includes(id))) rows.push(text);
          }
        }
        return rows.sort().join("\n");
      }),
  };
}

type Type = { type: string; value?: any; tableName?: string };
/** Something the argument `name` of this type accepts. */
function example(type: Type, named: Record<string, string>, optional: boolean, name = ""): unknown {
  if (type.type === "id") return named[type.tableName!];
  if (type.type === "string") return named[name] ?? { query: "thing", status: "todo", body: "b", url: "https://example.com" }[name] ?? "x";
  if (type.type === "number") return 1;
  if (type.type === "boolean") return true;
  if (type.type === "literal") return type.value;
  if (type.type === "array") return [example(type.value, named, optional, name)];
  if (type.type === "union") return example(type.value[0], named, optional, name);
  if (type.type !== "object") return undefined;
  const fields = Object.entries(type.value as Record<string, { fieldType: Type; optional: boolean }>);
  return Object.fromEntries(fields.filter(([, field]) => optional || !field.optional).map(([key, field]) => [key, example(field.fieldType, named, optional, key)]));
}

const functions: { name: string; isQuery: boolean; args: Type }[] = [];
for (const [path, load] of Object.entries(modules)) {
  if (/_generated|convex\.config|^\.\/(lib|mcp|api|extensions)\//.test(path)) continue;
  for (const [name, fn] of Object.entries<any>(await load())) {
    if (fn?.isPublic && (fn.isQuery || fn.isMutation)) functions.push({ name: `${path.slice(2, -3)}:${name}`, isQuery: Boolean(fn.isQuery), args: JSON.parse(fn.exportArgs()) });
  }
}

/** The functions that showed or changed something hidden, called by asha in this role. */
async function reaching(role: "member" | "admin") {
  const reached = new Set<string>();
  for (const { name, isQuery, args: type } of functions) {
    for (const where of ["in the Team", "in the Project", "around them"]) {
      // A change to what they do see may touch the rest, such as closing its Cycle.
      if (where === "around them" && !isQuery) continue;
      for (const optional of [true, false]) {
        const { ids, as, hiddenRows } = await setup(role);
        const args = example(type, ids.calls[where]!, optional) as Record<string, unknown>;
        const before = isQuery ? "" : await hiddenRows();
        const answer = await (isQuery ? as.query(makeFunctionReference<"query">(name), args) : as.mutation(makeFunctionReference<"mutation">(name), args)).catch(
          (error) => `threw ${error.data ?? error.message}`,
        );
        const said = JSON.stringify(args);
        const text = (JSON.stringify(answer) ?? "").replace(/hiddenFromDashboard|HIDDEN-\d not found/g, "");
        const shows = /hidden/i.test(text) || ids.hidden.some((id) => text.includes(id) && !said.includes(id));
        if (shows || (!isQuery && (await hiddenRows()) !== before)) reached.add(name);
      }
    }
  }
  return [...reached].sort();
}

assert.deepEqual(await reaching("member"), [
  "issueTemplates:create", // keeps the label ID it was given
  "notifications:list", // their own, without the issue's title
  "projects:removeMilestone", // takes a milestone they see off every issue
]);
assert.ok((await reaching("admin")).length > 65, "the same calls do reach it for an admin");

// ─── What the calls above can't do with the same arguments ──────────────────

type Ids = Awaited<ReturnType<typeof setup>>["ids"];
const open = (ids: Ids) => ids.calls["around them"]!;
const refused: [string, (ids: Ids) => Record<string, unknown>, RegExp][] = [
  // Not "only its lead may", which would say it is there.
  ["projects:update", (ids) => ({ projectId: ids.hiddenProject.projects, name: "n" }), /^Project not found/],
  ["projects:addMember", (ids) => ({ projectId: ids.hiddenProject.projects, userId: ids.asha }), /^Project not found/],
  ["projects:removeMember", (ids) => ({ projectId: ids.hiddenProject.projects, userId: ids.asha }), /^Project not found/],
  ["projects:removeMilestone", (ids) => ({ milestoneId: ids.hiddenProject.milestones }), /^(Project|Milestone) not found/],
  ["issues:update", (ids) => ({ issueId: ids.inTeam.issues, title: "t" }), /^Issue not found/],
  ["issues:update", (ids) => ({ issueId: ids.inProject.issues, title: "t" }), /^Issue not found/],
  ["issues:moveToTeam", (ids) => ({ issueId: ids.inProject.issues, targetTeamId: ids.otherTeam.teams }), /^Issue not found/],
  ["issues:bulkMoveToTeam", (ids) => ({ issueIds: [open(ids).issues, ids.inTeam.issues], targetTeamId: ids.otherTeam.teams }), /^Issue not found/],
  // Nor does an issue they see go there, or under one, or get linked to one.
  ["issues:moveToTeam", (ids) => ({ issueId: open(ids).issues, targetTeamId: ids.hiddenTeam.teams }), /^Target team not found/],
  ["issues:bulkMoveToTeam", (ids) => ({ issueIds: [open(ids).issues], targetTeamId: ids.hiddenTeam.teams }), /^Target team not found/],
  ["issues:moveToProject", (ids) => ({ issueId: open(ids).issues, projectId: ids.hiddenProject.projects }), /^Project not found/],
  ["issues:update", (ids) => ({ issueId: open(ids).issues, projectId: ids.hiddenProject.projects }), /^Project not found/],
  ["issues:update", (ids) => ({ issueId: open(ids).issues, milestoneId: ids.hiddenProject.milestones }), /^Milestone not found/],
  ["issues:update", (ids) => ({ issueId: open(ids).issues, parentIssueId: ids.inTeam.issues }), /^Parent issue not found/],
  ["issues:create", (ids) => ({ workspaceId: ids.ws, title: "t", teamId: ids.hiddenTeam.teams }), /^Team not found/],
  ["issues:create", (ids) => ({ workspaceId: ids.ws, title: "t", teamId: ids.openTeam.teams, projectId: ids.hiddenProject.projects }), /^Project not found/],
  ["issues:create", (ids) => ({ workspaceId: ids.ws, title: "t", teamId: ids.openTeam.teams, milestoneId: ids.hiddenProject.milestones }), /^Milestone not found/],
  ["issues:create", (ids) => ({ workspaceId: ids.ws, title: "t", teamId: ids.openTeam.teams, parentIssueId: ids.inProject.issues }), /^Parent issue not found/],
  ["issues:update", (ids) => ({ issueId: open(ids).issues, labelIds: [ids.hiddenTeam.labels] }), /^Label not found/],
  ["issues:create", (ids) => ({ workspaceId: ids.ws, title: "t", teamId: ids.openTeam.teams, labelIds: [ids.hiddenTeam.labels] }), /^Label not found/],
  ["issueRelations:create", (ids) => ({ issueId: open(ids).issues, relatedIssueId: ids.inProject.issues, type: "blocks" }), /^Related issue not found/],
  ["issueRelations:remove", (ids) => ({ relationId: open(ids).issueRelations }), /^Relation not found/],
];
for (const [name, argsFor, why] of refused) {
  const run = async (role: "member" | "admin") => {
    const { ids, as } = await setup(role);
    return await as.mutation(makeFunctionReference<"mutation">(name), argsFor(ids));
  };
  await assert.rejects(run("member"), (error: any) => why.test(error.data) && !/hidden/i.test(error.data), `${name} ${why}`);
  const forAdmin = await run("admin").then(() => "done", (error) => String(error.data ?? error.message));
  assert.doesNotMatch(forAdmin, why, `${name}: an admin isn't refused for that`);
}

for (const role of ["member", "admin"] as const) {
  const { ids, as, t } = await setup(role);
  const issueId = open(ids).issues as Id<"issues">;
  assert.equal((await as.query(api.issues.getById, { issueId })).subIssueCount, role === "admin" ? 1 : 0);

  // What the assistants are told, on behalf of the person who asked.
  const told = [
    await t.query(internal.issueChatQueries.getIssueContext, { issueId, userId: ids.asha }),
    await t.query(internal.workspaceChatQueries.getWorkspaceOverview, { workspaceId: ids.ws, userId: ids.asha }),
  ];
  for (const context of told) assert.equal(/hidden/i.test(JSON.stringify(context)), role === "admin");
  const aboutHidden = t.query(internal.issueChatQueries.getIssueContext, { issueId: ids.inTeam.issues, userId: ids.asha }).then(() => "told", (error) => error.message);
  assert.equal(await aboutHidden, role === "admin" ? "told" : "Issue not found");

  // A label it got from someone who sees that Team stays when its other labels change.
  await t.run((ctx) => ctx.db.insert("issueLabels", { workspaceId: ids.ws, issueId, labelId: ids.hiddenTeam.labels }));
  await as.mutation(api.issues.update, { issueId, labelIds: [ids.hiddenTeam.labels, ids.openTeam.labels] });
  assert.equal((await as.query(api.issues.getById, { issueId })).labels.length, 2);

  const past = (await as.query(api.activities.listByIssue, { issueId })).slice(0, 4).map((a) => [a.oldValue, a.newValue, Boolean(a.fromTeamId)]);
  assert.deepEqual(past, role === "admin"
    ? [["hidden · hers", "open · todo", true], ["hidden, as it was called", "open", false], ["hidden", "open", false], ["OPEN-1", "HIDDEN-2", false]]
    : [["another team · hers", "open · todo", false], ["another project", "open", false], ["another milestone", "open", false], ["OPEN-1", "another issue", false]]);

  const recorded = ids.inTeam.testRuns;
  await t.run(async (ctx) => ctx.db.patch(recorded, { recordingStorageId: await ctx.storage.store(new Blob(["x"])) }));
  assert.equal(Boolean(await as.query(api.testRuns.getRecordingUrl, { testRunId: recorded })), role === "admin");

  // An environment's saved sign-ins are for its own workspace's issues.
  const environmentId = await t.run(async (ctx) => {
    const workspaceId = await ctx.db.insert("workspaces", { name: "elsewhere", slug: "elsewhere", ownerId: ids.asha });
    return await ctx.db.insert("environments", { workspaceId, name: "e", url: "https://example.com", variables: [], createdBy: ids.asha, sortOrder: 0 });
  });
  await assert.rejects(as.mutation(api.testRuns.create, { issueId, environmentId, steps: [{ instruction: "s" }] }), /Environment not found/);

  await t.run((ctx) => ctx.db.patch(issueId, { creatorId: ids.boss }));
  const removed = await as.mutation(api.issues.remove, { issueId }).then(() => "removed", (error) => error.data);
  assert.equal(removed, role === "admin" ? "removed" : "Only admins or the issue creator can delete issues");

  // A private Team that is deleted doesn't leave its label and view to everyone.
  await t.withIdentity({ email: "boss@test.dev" }).mutation(api.teams.remove, { teamId: ids.hiddenTeam.teams, transferToTeamId: ids.otherTeam.teams });
  const left = [await as.query(api.labels.list, { workspaceId: ids.ws }), await as.query(api.views.list, { workspaceId: ids.ws })];
  for (const things of left) assert.equal(things.some((thing) => thing.name === "hidden"), role === "admin");
}

// A viewer isn't told that only their role is in the way.
{
  const { ids, as } = await setup("viewer");
  await assert.rejects(as.mutation(api.labels.update, { labelId: ids.hiddenTeam.labels, name: "n" }), /Label not found/);
  await assert.rejects(as.mutation(api.labels.update, { labelId: ids.openTeam.labels, name: "n" }), /Insufficient permissions/);
  const move = (targetTeamId: Id<"teams">) => as.mutation(api.issues.bulkMoveToTeam, { issueIds: [open(ids).issues as Id<"issues">], targetTeamId });
  await assert.rejects(move(ids.hiddenTeam.teams), /Target team not found/);
  await assert.rejects(move(ids.otherTeam.teams), /Insufficient permissions/);
}

// A deleted issue leaves nothing behind, whoever deletes it, but its sub-issues.
const deletes: Record<string, (made: Awaited<ReturnType<typeof setup>>, issueId: Id<"issues">) => Promise<unknown>> = {
  "in the app": ({ as }, issueId) => as.mutation(api.issues.remove, { issueId }),
  "with a key": ({ t, ids }, issueId) => t.mutation(internal.api.internal.deleteIssue, { issueId, userId: ids.asha }),
  "with its Team": ({ as, ids }) => as.mutation(api.teams.remove, { teamId: ids.openTeam.teams }),
};
for (const [how, run] of Object.entries(deletes)) {
  const made = await setup("admin");
  const { ids, t } = made;
  const { issues, testRuns, attachments } = open(ids) as { issues: Id<"issues">; testRuns: Id<"testRuns">; attachments: Id<"attachments"> };
  await t.run(async (ctx) => {
    const file = () => ctx.storage.store(new Blob(["x"]));
    await ctx.db.insert("issueSubscriptions", { issueId: issues, userId: ids.asha });
    await ctx.db.insert("issueLabels", { workspaceId: ids.ws, issueId: issues, labelId: ids.openTeam.labels });
    await ctx.db.patch(attachments, { storageId: await file() });
    await ctx.db.patch(testRuns, { recordingStorageId: await file() });
    const step = (await ctx.db.query("testRunSteps").withIndex("by_test_run", (q) => q.eq("testRunId", testRuns)).first())!;
    await ctx.db.patch(step._id, { screenshotStorageId: await file(), visualDiff: { score: 1, diffImageStorageId: await file(), referenceImageStorageId: await file() } });
    // Its sub-issue is in another Team, as they often are.
    await ctx.db.patch(ids.inProject.issues, { teamId: ids.otherTeam.teams });
  });
  await run(made, issues);
  await t.run(async (ctx) => {
    for (const table of Object.keys(schema.tables)) {
      const rows = JSON.stringify(await ctx.db.query(table as "issues").collect());
      assert.ok(!rows.includes(issues) && !rows.includes(testRuns), `deleted ${how}, an issue leaves ${table}`);
    }
    assert.equal((await ctx.db.system.query("_storage").collect()).length, 0, `deleted ${how}, an issue leaves files`);
    assert.ok(await ctx.db.get(ids.inProject.issues), "its sub-issue stays");
  });
}

console.log("appPrivate.test.ts: all assertions passed");
process.exit(0);
