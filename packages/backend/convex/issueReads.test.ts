/**
 * Run with: bun packages/backend/convex/issueReads.test.ts
 * The phone's slim issue reads: My issues, the Project board, identifier
 * lookup, search visibility and the History read.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const ids = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
  const me = await user("me");
  const other = await user("other");
  const workspace = async (slug: string) => {
    const id = await ctx.db.insert("workspaces", { name: slug, slug, ownerId: other });
    for (const userId of [me, other]) await ctx.db.insert("workspaceMembers", { workspaceId: id, userId, role: "member" });
    return id;
  };
  const ws = await workspace("main");
  const elsewhere = await workspace("elsewhere");

  const team = (workspaceId: Id<"workspaces">, name: string, isPrivate = false) =>
    ctx.db.insert("teams", { workspaceId, name, identifier: name.toUpperCase(), isPrivate, issueCounter: 9 });
  const dev = await team(ws, "Dev");
  const qa = await team(ws, "QA");
  const secret = await team(ws, "Secret", true);
  const far = await team(elsewhere, "Far");
  await ctx.db.insert("teamMembers", { teamId: secret, userId: other });

  // Names repeat across Teams with different kinds, so the kind must be joined on the Team.
  const states: [Id<"teams">, string, Doc<"workflowStates">["type"], number][] = [
    [dev, "Todo", "unstarted", 0], [dev, "Doing", "started", 1], [dev, "Done", "completed", 2],
    [qa, "Testing", "started", 1], [qa, "Todo", "started", 0], [qa, "Passed", "completed", 2],
    [secret, "Todo", "unstarted", 0],
  ];
  for (const [teamId, name, type, position] of states) {
    await ctx.db.insert("workflowStates", { teamId, workspaceId: ws, name, color: teamId === qa ? "#0a0" : "#000", type, position, isDefault: position === 0, role: name === "Doing" ? "developer" : undefined });
  }

  const project = (name: string, isPrivate = false) =>
    ctx.db.insert("projects", { workspaceId: ws, name, status: "in_progress", isPrivate, leadId: isPrivate ? other : undefined });
  const payments = await project("Payments");
  const onboarding = await project("Onboarding");
  const hidden = await project("Hidden roadmap", true);

  const cycle = await ctx.db.insert("cycles", { workspaceId: ws, name: "Cycle 1", status: "active", startDate: 0, endDate: 1, creatorId: other });

  let sortOrder = 0;
  const issue = (identifier: string, teamId: Id<"teams">, extra: Partial<Doc<"issues">> = {}) =>
    ctx.db.insert("issues", {
      workspaceId: ws, teamId, number: 1, identifier, title: identifier, status: "Todo", priority: "none",
      sortOrder: sortOrder++, creatorId: other, description: "<p>long html</p>", ...extra,
    });
  return {
    me, other, ws, dev, qa, secret, payments, onboarding, hidden, cycle,
    // Hidden ones first, so a search that filters after taking `limit` comes back empty.
    sec1: await issue("SECRET-1", secret, { title: "Secret launch plan", designerId: me }),
    sec2: await issue("SECRET-2", secret, { title: "Launch checklist", projectId: payments }),
    archived: await issue("DEV-4", dev, { title: "Launch archived", developerId: me, isArchived: true }),
    dev1: await issue("DEV-1", dev, { title: "Launch payments", productLeadId: me, developerId: me, projectId: payments, status: "Doing", priority: "high", dueDate: 1_700_000_000_000, cycleId: cycle, commentCount: 2 }),
    dev2: await issue("DEV-2", dev, { title: "Login page", qaId: me, projectId: onboarding }),
    dev3: await issue("DEV-3", dev, { title: "Legacy", assigneeId: me, productLeadId: other }),
    dev5: await issue("DEV-5", dev, { title: "Roadmap item", developerId: me, projectId: hidden }),
    dev6: await issue("DEV-6", dev, { title: "Shipped", projectId: payments, status: "Done" }),
    dev7: await issue("DEV-7", dev, { title: "DEV-7 follows up DEV-2", projectId: onboarding }),
    // Dev has more Payments issues than QA, but fewer open ones.
    dev8: await issue("DEV-8", dev, { title: "Shipped too", projectId: payments, status: "Done" }),
    qa1: await issue("QA-1", qa, { title: "Test payments", designerId: me, projectId: payments }),
    qa2: await issue("QA-2", qa, { title: "Test refunds", projectId: payments }),
    far1: await issue("FAR-1", far, { workspaceId: elsewhere, productLeadId: me }),
  };
});
const asMe = t.withIdentity({ email: "me@test.dev" });
const asOther = t.withIdentity({ email: "other@test.dev" });

// ─── listMine ─────────────────────────────────────────────────────────────
const mine = await asMe.query(api.issues.listMine, { workspaceId: ids.ws });
assert.deepEqual(
  mine.map((r) => r.identifier),
  ["DEV-1", "DEV-2", "QA-1"],
  "Roles only: no private-Team, archived, private-Project, legacy-assignee or other-workspace issues",
);
for (const row of mine) {
  assert.equal("description" in row, false, `${row.identifier} carries no description`);
}
assert.deepEqual(mine[0], {
  _id: ids.dev1, identifier: "DEV-1", title: "Launch payments", status: "Doing", statusType: "started",
  statusColor: "#000", priority: "high", dueDate: 1_700_000_000_000, teamId: ids.dev, teamName: "Dev", myRoles: ["productLead", "developer"],
  // Who has it now, and how much was said about it.
  statusRole: "developer", productLeadId: ids.me, developerId: ids.me, commentCount: 2,
});
assert.equal(mine[1].statusType, "unstarted", "Dev's Todo is not started");
assert.equal(mine[2].statusType, "started", "QA's Todo is started: the kind is joined on the Team");
assert.equal(mine[2].statusColor, "#0a0", "and so is the color");
assert.deepEqual(mine.map((r) => r.myRoles), [["productLead", "developer"], ["qa"], ["designer"]]);
assert.deepEqual((await asOther.query(api.issues.listMine, { workspaceId: ids.ws })).map((r) => r.identifier), ["DEV-3"]);

// ─── Project board ────────────────────────────────────────────────────────
const teamAndProject = await asMe.query(api.issues.list, { workspaceId: ids.ws, teamId: ids.dev, projectId: ids.payments });
assert.deepEqual(teamAndProject.map((i) => i.identifier), ["DEV-1", "DEV-6", "DEV-8"], "issues.list applies projectId with teamId");

const devBoard = await asMe.query(api.projects.getBoard, { projectId: ids.payments, teamId: ids.dev });
assert.ok(devBoard);
assert.deepEqual(devBoard.issues.map((r) => r.identifier), ["DEV-1", "DEV-6", "DEV-8"], "only that Project's issues in that Team");
assert.equal(devBoard.selectedTeamId, ids.dev);
assert.deepEqual(devBoard.states.map((s) => s.name), ["Todo", "Doing", "Done"]);
assert.equal(devBoard.issues.some((r) => "description" in r), false);

const board = await asMe.query(api.projects.getBoard, { projectId: ids.payments });
assert.ok(board);
assert.deepEqual(
  board.teams,
  [{ _id: ids.qa, name: "QA", openCount: 2 }, { _id: ids.dev, name: "Dev", openCount: 1 }],
  "open counts per visible Team; the private Team is left out",
);
assert.equal(board.selectedTeamId, ids.qa, "defaults to the Team with the most open issues, not the most issues");
assert.deepEqual(board.issues.map((r) => r.identifier), ["QA-1", "QA-2"]);
assert.deepEqual(board.states.map((s) => s.name), ["Todo", "Testing", "Passed"], "workflow order");
assert.deepEqual(board.stats, { total: 5, completed: 2, inProgress: 3 }, "stats skip the private-Team issue");
const secretBoard = await asMe.query(api.projects.getBoard, { projectId: ids.payments, teamId: ids.secret });
assert.deepEqual([secretBoard?.issues, secretBoard?.states], [[], []], "a hidden Team shows nothing");
assert.equal(await asMe.query(api.projects.getBoard, { projectId: ids.hidden }), null, "private Project: null");
assert.equal((await asOther.query(api.projects.getBoard, { projectId: ids.payments }))?.stats.total, 6, "a Secret member sees it");
const listed = async (as: typeof asMe) => {
  const row = (await as.query(api.projects.list, { workspaceId: ids.ws })).find((p) => p._id === ids.payments);
  return [row?.issueCount, row?.completedIssueCount];
};
assert.deepEqual(await listed(asMe), [5, 2], "list's progress skips a private Team's issues, like getBoard's stats");
assert.deepEqual(await listed(asOther), [6, 2], "a Secret member counts them");

// ─── findByIdentifier ─────────────────────────────────────────────────────
assert.equal(await asMe.query(api.issues.findByIdentifier, { workspaceId: ids.ws, identifier: "NOPE-1" }), null);
assert.equal((await asMe.query(api.issues.findByIdentifier, { workspaceId: ids.ws, identifier: "dev-1" }))?._id, ids.dev1);
assert.equal(await asMe.query(api.issues.findByIdentifier, { workspaceId: ids.ws, identifier: "SECRET-1" }), null, "a private Team's issue isn't found by a non-member");
assert.equal((await asOther.query(api.issues.findByIdentifier, { workspaceId: ids.ws, identifier: "SECRET-1" }))?._id, ids.sec1, "but is by a Team member");
await assert.rejects(
  asMe.query(api.issues.getByIdentifier, { workspaceId: ids.ws, identifier: "NOPE-1" }),
  /NOPE-1 not found/,
  "the web's getByIdentifier still throws",
);

// ─── getForPhone ──────────────────────────────────────────────────────────
await t.run(async (ctx) => {
  await ctx.db.patch(ids.dev2, { parentIssueId: ids.dev1 });
  await ctx.db.patch(ids.sec2, { parentIssueId: ids.dev1 });
  await ctx.db.patch(ids.archived, { parentIssueId: ids.dev1 });
  await ctx.db.patch(ids.qa1, { parentIssueId: ids.sec1, type: "bug" });
});
const phone = await asMe.query(api.issues.getForPhone, { issueId: ids.dev1 });
assert.ok(phone);
assert.deepEqual(
  { ...phone, roles: undefined, subIssues: undefined },
  {
    _id: ids.dev1, identifier: "DEV-1", title: "Launch payments", status: "Doing", statusType: "started", statusColor: "#000",
    priority: "high", dueDate: 1_700_000_000_000, teamId: ids.dev, teamName: "Dev", workspaceId: ids.ws,
    description: "<p>long html</p>", type: "story", project: { _id: ids.payments, name: "Payments" }, parent: null,
    _creationTime: phone._creationTime, cycle: { _id: ids.cycle, name: "Cycle 1" },
    statusRole: "developer", productLeadId: ids.me, developerId: ids.me, commentCount: 2,
    roles: undefined, subIssues: undefined, canEdit: true, canComment: true,
  },
);
assert.deepEqual(
  Object.fromEntries(Object.entries(phone.roles).map(([role, person]) => [role, person?.name ?? null])),
  { productLead: "me", designer: null, developer: "me", qa: null },
);
assert.deepEqual(phone.subIssues.map((r) => r.identifier), ["DEV-2"], "sub-issues skip private-Team and archived ones");
assert.equal("description" in phone.subIssues[0], false, "sub-issues are slim rows");
const child = await asMe.query(api.issues.getForPhone, { issueId: ids.dev2 });
assert.deepEqual(child?.parent, { _id: ids.dev1, identifier: "DEV-1", title: "Launch payments" });
const orphan = await asMe.query(api.issues.getForPhone, { issueId: ids.qa1 });
assert.equal(orphan?.parent, null, "a parent in a private Team isn't shown");
assert.equal(orphan?.type, "bug");
assert.equal((await asOther.query(api.issues.getForPhone, { issueId: ids.qa1 }))?.parent?.identifier, "SECRET-1", "but is to a Team member");
assert.equal(await asMe.query(api.issues.getForPhone, { issueId: ids.sec1 }), null, "a private Team's issue: null");
assert.equal(await asMe.query(api.issues.getForPhone, { issueId: ids.dev5 }), null, "a private Project's issue: null");
assert.equal((await asMe.query(api.issues.getForPhone, { issueId: ids.archived }))?.identifier, "DEV-4", "an archived issue still opens");
const outsider = await t.run((ctx) => ctx.db.insert("users", { name: "out", email: "out@test.dev", platformRole: "client" }));
assert.ok(outsider);
assert.equal(await t.withIdentity({ email: "out@test.dev" }).query(api.issues.getForPhone, { issueId: ids.dev1 }), null, "another workspace's issue: null");
await t.run(async (ctx) => {
  const elsewhere = await ctx.db.insert("workspaces", { name: "third", slug: "third", ownerId: outsider });
  const cycleId = await ctx.db.insert("cycles", { workspaceId: elsewhere, name: "Not yours", status: "active", startDate: 0, endDate: 1, creatorId: outsider });
  await ctx.db.patch(ids.archived, { cycleId });
});
assert.equal((await asMe.query(api.issues.getForPhone, { issueId: ids.archived }))?.cycle, null, "another workspace's cycle isn't named");
await t.run((ctx) => ctx.db.delete(ids.dev6));
assert.equal(await asMe.query(api.issues.getForPhone, { issueId: ids.dev6 }), null, "a deleted issue: null");

// ─── Relations on the phone ───────────────────────────────────────────────
await t.run(async (ctx) => {
  for (const [relatedIssueId, type] of [[ids.sec1, "blocks"], [ids.dev2, "related"], [ids.dev5, "blocked_by"], [ids.archived, "duplicate"]] as const) {
    await ctx.db.insert("issueRelations", { issueId: ids.dev1, relatedIssueId, workspaceId: ids.ws, type });
  }
});
const relationsOf = async (as: typeof asMe) =>
  (await as.query(api.issueRelations.listForPhone, { issueId: ids.dev1 })).map((r) => [r.type, r.relatedIssue.identifier]);
assert.deepEqual(
  await relationsOf(asMe),
  [["related", "DEV-2"], ["duplicate", "DEV-4"]],
  "related issues in a private Team or Project are left out; archived ones stay",
);
assert.deepEqual(
  await relationsOf(asOther),
  [["blocks", "SECRET-1"], ["related", "DEV-2"], ["blocked_by", "DEV-5"], ["duplicate", "DEV-4"]],
  "a Secret member and the Hidden roadmap lead see them all",
);
assert.deepEqual(await asMe.query(api.issueRelations.listForPhone, { issueId: ids.sec1 }), [], "a hidden issue's relations: none");
assert.equal((await asMe.query(api.issueRelations.listByIssue, { issueId: ids.dev1 })).length, 4, "the web's listByIssue is unchanged");

// ─── search ───────────────────────────────────────────────────────────────
const search = (as: typeof asMe, query: string, limit?: number) =>
  as.query(api.search.searchIssues, { workspaceId: ids.ws, query, limit }).then((rows) => rows.map((r) => r.identifier));
assert.deepEqual(await search(asMe, "secret"), [], "a private-Team issue is hidden from a non-member");
assert.deepEqual(await search(asOther, "secret"), ["SECRET-1"], "and shown to a member");
assert.deepEqual(await search(asMe, "SECRET-1"), [], "also when typed as an identifier");
assert.deepEqual(await search(asMe, "launch", 1), ["DEV-1"], "hidden and archived hits don't use up the limit");
assert.deepEqual((await search(asMe, "launch")).sort(), ["DEV-1"], "no archived issue");
assert.deepEqual(await search(asMe, "roadmap"), [], "a private-Project issue is hidden");
assert.deepEqual(await search(asMe, "dev-2"), ["DEV-2", "DEV-7"], "an exact identifier comes first, then title hits");
assert.deepEqual(await search(asMe, "dev-7"), ["DEV-7"], "a title hit that is the exact match isn't listed twice");

const projects = (as: typeof asMe, query: string) =>
  as.query(api.search.searchProjects, { workspaceId: ids.ws, query }).then((rows) => rows.map((r) => r.name));
assert.deepEqual(await projects(asMe, "roadmap"), [], "a private Project is hidden from a non-member");
assert.deepEqual(await projects(asOther, "roadmap"), ["Hidden roadmap"], "and shown to its lead");
assert.deepEqual(await projects(asMe, "payments"), ["Payments"]);

const found = await asMe.query(api.search.searchIssues, { workspaceId: ids.ws, query: "QA-1" });
assert.deepEqual([found[0].identifier, found[0].statusType], ["QA-1", "started"], "the kind of its status is joined on the Team");
assert.equal(found[0].designerId, ids.me, "and who is on it, for the row");

const comments = (as: typeof asMe, query: string, limit?: number) =>
  as.query(api.search.searchComments, { workspaceId: ids.ws, query, limit }).then((rows) => rows.map((r) => r.issueIdentifier));
await t.run(async (ctx) => {
  // Hidden ones first, as above.
  for (const issueId of [ids.sec1, ids.archived, ids.dev5, ids.dev1]) {
    await ctx.db.insert("comments", { issueId, workspaceId: ids.ws, authorId: ids.other, body: "Budget agreed", updatedAt: 0 });
  }
});
assert.deepEqual(await comments(asMe, "budget", 1), ["DEV-1"], "no comment from an issue the caller can't see, and none used up the limit");
assert.deepEqual((await comments(asOther, "budget")).sort(), ["DEV-1", "DEV-5", "SECRET-1"], "shown to those who can see the issue");
const [comment] = await asMe.query(api.search.searchComments, { workspaceId: ids.ws, query: "budget" });
assert.deepEqual([comment.snippet, comment.authorName], ["Budget agreed", "other"], "with what it says and who wrote it");

const documents = (query: string) =>
  asMe.query(api.search.searchDocuments, { workspaceId: ids.ws, query }).then((rows) => rows.map((r) => [r.name, r.folderName]));
await t.run(async (ctx) => {
  const drive = { driveId: "d", createdBy: ids.other };
  const file = { ...drive, driveUrl: "https://drive.test/d", mimeType: "application/pdf" };
  const folderId = await ctx.db.insert("documentFolders", { workspaceId: ids.ws, name: "Handbook", ...drive });
  const { workspaceId: elsewhere } = (await ctx.db.get(ids.far1))!;
  await ctx.db.insert("documents", { workspaceId: ids.ws, folderId, name: "Handoff checklist", ...file });
  await ctx.db.insert("documents", { workspaceId: ids.ws, name: "Handoff notes", ...file });
  await ctx.db.insert("documents", { workspaceId: elsewhere, name: "Handoff elsewhere", ...file });
});
assert.deepEqual((await documents("handoff")).sort(), [["Handoff checklist", "Handbook"], ["Handoff notes", null]], "this workspace's documents, with their folder");
assert.deepEqual(await documents(" "), [], "nothing typed finds nothing");
await assert.rejects(t.withIdentity({ email: "out@test.dev" }).query(api.search.searchDocuments, { workspaceId: ids.ws, query: "handoff" }), "members only");

// ─── History ──────────────────────────────────────────────────────────────
await t.run(async (ctx) => {
  const base = { issueId: ids.dev1, workspaceId: ids.ws, actorId: ids.other };
  await ctx.db.insert("activities", { ...base, type: "created" });
  await ctx.db.insert("activities", { ...base, type: "updated", field: "description", oldValue: "<p>old</p>", newValue: "<p>new</p>" });
  await ctx.db.insert("activities", { ...base, type: "updated", field: "title", oldValue: "a", newValue: "b" });
});
await assert.rejects(asMe.query(api.activities.listHistory, { issueId: ids.sec1 }), /Issue not found/, "a private Team's history is hidden from a non-member");
assert.ok(Array.isArray(await asOther.query(api.activities.listHistory, { issueId: ids.sec1 })), "but readable by a Team member");
const history = await asMe.query(api.activities.listHistory, { issueId: ids.dev1 });
assert.deepEqual(history.map((a) => [a.type, a.field ?? null]), [["created", null], ["updated", "description"], ["updated", "title"]]);
assert.equal("oldValue" in history[1] || "newValue" in history[1], false, "description values are stripped");
assert.equal(history[1].actor?.name, "other", "the actor stays");
assert.deepEqual([history[2].oldValue, history[2].newValue], ["a", "b"], "other fields keep their values");
const full = await asMe.query(api.activities.listByIssue, { issueId: ids.dev1 });
assert.equal(full[1].newValue, "<p>new</p>", "the web's listByIssue is unchanged");

console.log("issueReads: all passed");
