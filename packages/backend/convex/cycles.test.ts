/**
 * Run with: bun packages/backend/convex/cycles.test.ts
 * Cycles: counts, which issues can be put in one, and what completing one does.
 */

import assert from "node:assert/strict";
import { convexTest } from "convex-test";

import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import schema from "./schema";
import { modules } from "./test.setup";

const t = convexTest(schema, modules);
const DAY = 86_400_000;
const ids = await t.run(async (ctx) => {
  const user = (name: string) => ctx.db.insert("users", { name, email: `${name}@test.dev`, platformRole: "client" });
  const admin = await user("admin");
  const member = await user("member");
  const stranger = await user("stranger");
  const workspace = async (slug: string, people: [Id<"users">, "admin" | "member"][]) => {
    const workspaceId = await ctx.db.insert("workspaces", { name: slug, slug, ownerId: admin });
    for (const [userId, role] of people) await ctx.db.insert("workspaceMembers", { workspaceId, userId, role });
    return workspaceId;
  };
  const ws = await workspace("main", [[admin, "admin"], [member, "member"]]);
  const elsewhere = await workspace("elsewhere", [[stranger, "admin"]]);

  const team = async (workspaceId: Id<"workspaces">, name: string, isPrivate = false) => {
    const id = await ctx.db.insert("teams", { workspaceId, name, identifier: name.toUpperCase(), isPrivate, issueCounter: 9 });
    const states: [string, Doc<"workflowStates">["type"]][] = [
      ["Todo", "unstarted"], ["Doing", "started"], ["Done", "completed"], ["Dropped", "cancelled"],
    ];
    for (const [position, [state, type]] of states.entries()) {
      await ctx.db.insert("workflowStates", { teamId: id, workspaceId, name: state, color: "#000", type, position, isDefault: position === 0 });
    }
    return id;
  };
  const dev = await team(ws, "Dev");
  const secret = await team(ws, "Secret", true);
  const far = await team(elsewhere, "Far");

  const cycle = (workspaceId: Id<"workspaces">, name: string, status: Doc<"cycles">["status"]) =>
    ctx.db.insert("cycles", { workspaceId, name, status, startDate: 10 * DAY, endDate: 20 * DAY, creatorId: admin });
  const active = await cycle(ws, "Cycle 1", "active");
  const next = await cycle(ws, "Cycle 2", "draft");
  const farDraft = await cycle(elsewhere, "Far 1", "draft");
  const farActive = await cycle(elsewhere, "Far 0", "active");

  let number = 0;
  const issue = (teamId: Id<"teams">, status: string, extra: Partial<Doc<"issues">> = {}) => {
    number += 1;
    return ctx.db.insert("issues", {
      workspaceId: ws, teamId, number, identifier: `X-${number}`, title: status, status, priority: "none", sortOrder: number, creatorId: admin, ...extra,
    });
  };
  return {
    ws, active, next, farDraft, farActive,
    todo: await issue(dev, "Todo", { cycleId: active }),
    doing: await issue(dev, "Doing", { cycleId: active }),
    done: await issue(dev, "Done", { cycleId: active }),
    dropped: await issue(dev, "Dropped", { cycleId: active }),
    archived: await issue(dev, "Todo", { cycleId: active, isArchived: true }),
    hidden: await issue(secret, "Todo", { cycleId: active }),
    loose: await issue(dev, "Todo"),
    hiddenLoose: await issue(secret, "Todo"),
    farIssue: await issue(far, "Todo", { workspaceId: elsewhere, cycleId: farDraft }),
    stray: await issue(far, "Todo", { workspaceId: elsewhere, cycleId: active }),
  };
});
const as = (name: string) => t.withIdentity({ email: `${name}@test.dev` });
const cycleOf = (issueId: Id<"issues">) => t.run(async (ctx) => (await ctx.db.get(issueId))?.cycleId ?? null);

// ─── Counts ───────────────────────────────────────────────────────────────
const list = await as("member").query(api.cycles.list, { workspaceId: ids.ws });
assert.deepEqual(list.map((c) => c.name), ["Cycle 1", "Cycle 2"]);
assert.deepEqual(
  list[0]!.stats,
  { total: 5, completed: 1, started: 1, cancelled: 1, remaining: 3 },
  "every team's issues, no archived ones and none of another workspace",
);
const running = await as("member").query(api.cycles.getActive, { workspaceId: ids.ws });
assert.deepEqual([running?.name, running?.stats], ["Cycle 1", list[0]!.stats], "the running cycle on its own counts the same");
await t.mutation(internal.analytics.snapshotActiveCycles, {});
const burndown = await as("member").query(api.analytics.burndownData, { workspaceId: ids.ws, cycleId: ids.active });
assert.equal(burndown?.snapshots[0]?.remaining, 3, "a day's snapshot counts the same issues");
assert.equal(
  await as("member").query(api.analytics.burndownData, { workspaceId: ids.ws, cycleId: ids.farActive }),
  null,
  "another workspace's cycle can't be read through one's own",
);

// ─── Adding and removing ──────────────────────────────────────────────────
const add = (issueIds: Id<"issues">[]) => as("member").mutation(api.cycles.addIssues, { cycleId: ids.next, issueIds });
await assert.rejects(add([ids.loose, ids.farIssue]), /not found/, "an issue of another workspace");
await assert.rejects(add([ids.hiddenLoose]), /not found/, "an issue the person can't see");
assert.equal(await cycleOf(ids.loose), null, "nothing is added when one of them is refused");
await add([ids.loose]);
assert.equal(await cycleOf(ids.loose), ids.next);
const takeOut = (issueIds: Id<"issues">[]) => as("member").mutation(api.cycles.removeIssues, { workspaceId: ids.ws, issueIds });
await assert.rejects(takeOut([ids.loose, ids.hidden]), /not found/, "or removed");
assert.equal(await cycleOf(ids.loose), ids.next, "nothing is removed when one of them is refused");
await takeOut([ids.loose]);
assert.equal(await cycleOf(ids.loose), null);

// ─── Dates ────────────────────────────────────────────────────────────────
await assert.rejects(
  as("member").mutation(api.cycles.update, { cycleId: ids.next, endDate: 5 * DAY }),
  /after start date/,
  "checked against the start it already has",
);

// ─── Completing ───────────────────────────────────────────────────────────
await as("member").mutation(api.cycles.addIssues, { cycleId: ids.active, issueIds: [ids.loose] });
const complete = (moveToCycleId?: Id<"cycles">, by = "admin") => as(by).mutation(api.cycles.complete, { cycleId: ids.active, moveToCycleId });
await assert.rejects(complete(ids.farDraft), /draft cycle/, "unfinished work can't go to another workspace's cycle");
await assert.rejects(complete(ids.next, "member"), /can't see/, "it would move work the member can't see");
await complete(ids.next);
const closing = await as("member").query(api.analytics.burndownData, { workspaceId: ids.ws, cycleId: ids.active });
assert.deepEqual(
  closing?.snapshots.map((s) => [s.remaining, s.completed, s.total]),
  [[4, 1, 6]],
  "the day's snapshot becomes the count at closing, before the unfinished work moves out",
);
assert.deepEqual(
  await Promise.all([ids.todo, ids.doing, ids.hidden].map(cycleOf)),
  [ids.next, ids.next, ids.next],
  "all unfinished work moves on",
);
assert.deepEqual(
  await Promise.all([ids.done, ids.dropped, ids.archived].map(cycleOf)),
  [ids.active, ids.active, ids.active],
  "finished work stays, and so does what was archived",
);
assert.equal(await cycleOf(ids.stray), ids.active, "another workspace's issue is left alone");
await as("member").mutation(api.cycles.start, { cycleId: ids.next });
await as("admin").mutation(api.cycles.removeIssues, { workspaceId: ids.ws, issueIds: [ids.hidden] });
await as("member").mutation(api.cycles.complete, { cycleId: ids.next });
assert.equal(await cycleOf(ids.todo), null, "with no cycle to go to, it goes back to the backlog");

console.log("cycles: all passed");
