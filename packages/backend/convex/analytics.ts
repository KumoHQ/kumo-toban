/**
 * What the analytics page and a cycle's burndown read, and the daily count the
 * burndown is drawn from. The page's two queries leave out the issues of teams
 * and projects the caller can't see; the burndown counts the whole cycle.
 */

import { v } from "convex/values";
import { query, internalMutation } from "./_generated/server";
import { withWorkspaceAccess } from "./lib/auth";
import { listedIssueRows } from "./lib/issueReads";
import { pastStates, statesByTeam } from "./lib/pastStates";
import type { WorkspaceRole } from "./lib/permissions";
import { ROLES, type Role } from "./lib/roles";
import { canAccessTeam, filterVisibleIssues, issueVisibility } from "./lib/visibility";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx, MutationCtx } from "./_generated/server";

// ─── Helpers ──────────────────────────────────────────────────────────

/**
 * Build a map of "teamId:stateName" → stateType for classifying issues.
 * Reuses the exact pattern from cycles.ts.
 */
async function buildStateMap(
  ctx: { db: QueryCtx["db"] | MutationCtx["db"] },
  teamIds: Id<"teams">[],
): Promise<Map<string, string>> {
  const allStates = await Promise.all(
    teamIds.map((tid) =>
      ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q: any) => q.eq("teamId", tid))
        .collect(),
    ),
  );
  const stateMap = new Map<string, string>();
  for (const states of allStates) {
    for (const s of states) {
      stateMap.set(`${s.teamId}:${s.name}`, s.type);
    }
  }
  return stateMap;
}

/**
 * Classify issues into completed/cancelled/remaining using stateMap.
 */
function classifyIssues(
  issues: Doc<"issues">[],
  stateMap: Map<string, string>,
) {
  let completed = 0;
  let cancelled = 0;
  for (const issue of issues) {
    const stateType = stateMap.get(`${issue.teamId}:${issue.status}`);
    if (stateType === "completed") completed++;
    else if (stateType === "cancelled") cancelled++;
  }
  return {
    total: issues.length,
    completed,
    cancelled,
    remaining: issues.length - completed - cancelled,
  };
}

// ─── The analytics page ──────────────────────────────────────────────

/** Every open issue in the workspace that the caller can see. */
export const openIssues = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);
    const found: Doc<"issues">[] = [];
    for (const state of (await visibleTeams(ctx, args.workspaceId, user, role)).flatMap((team) => team.states)) {
      if (state.type === "completed" || state.type === "cancelled") continue;
      found.push(...(await issuesIn(ctx, state).collect()));
    }
    return await listedIssueRows(ctx, await filterVisibleIssues(ctx, found, user, role));
  },
});

/** How many finished issues `timeWithRoles` takes the median of. */
const FINISHED = 50;
/** shortcut: how many it reads per state to find them, raise when that many archived or private ones come first. */
const FINISHED_READ = 500;

/**
 * How long each Role usually has an issue: the median, in milliseconds, over
 * the newest finished issues that spent any time with that Role. An issue is
 * with the Role of the Workflow state it is in, whoever holds it.
 */
export const timeWithRoles = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);
    const teams = await visibleTeams(ctx, args.workspaceId, user, role);
    const isVisible = issueVisibility(ctx, user, role);
    const finished: Doc<"issues">[] = [];
    for (const state of teams.flatMap((team) => team.states)) {
      if (state.type !== "completed") continue;
      let read = 0;
      let kept = 0;
      for await (const issue of issuesIn(ctx, state).order("desc")) {
        if (await isVisible(issue)) {
          finished.push(issue);
          kept += 1;
        }
        read += 1;
        if (kept === FINISHED || read === FINISHED_READ) break;
      }
    }
    finished.sort((a, b) => b._creationTime - a._creationTime);
    const issues = finished.slice(0, FINISHED);

    const byTeam = statesByTeam(teams);
    const spent = new Map<Role, number[]>(ROLES.map((r) => [r, []]));
    await Promise.all(
      issues.map(async (issue) => {
        const activities = await ctx.db.query("activities").withIndex("by_issue", (q) => q.eq("issueId", issue._id)).collect();
        const states = byTeam.get(issue.teamId) ?? [];
        const times = new Map<Role, number>();
        // Not the newest stretch, which is the finished state it is in.
        for (const { state, from, to } of pastStates({ issue, states, statesByTeam: byTeam, activities }).slice(1)) {
          if (state?.role) times.set(state.role, (times.get(state.role) ?? 0) + to - from);
        }
        for (const [r, time] of times) spent.get(r)!.push(time);
      }),
    );

    return {
      issues: issues.length,
      roles: ROLES.flatMap((r) => {
        const times = spent.get(r)!.sort((a, b) => a - b);
        const middle = times.length / 2;
        const median = (times[Math.ceil(middle) - 1]! + times[Math.floor(middle)]!) / 2;
        return times.length ? [{ role: r, median, issues: times.length }] : [];
      }),
    };
  },
});

/** The teams of a workspace that `user` can see, with their Workflow states. */
async function visibleTeams(ctx: QueryCtx, workspaceId: Id<"workspaces">, user: Doc<"users">, role: WorkspaceRole) {
  const teams = await ctx.db.query("teams").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)).collect();
  const visible = await Promise.all(
    teams.map(async (team) => {
      if (!(await canAccessTeam(ctx, team, user._id, user.platformRole, role))) return [];
      return [{ ...team, states: await ctx.db.query("workflowStates").withIndex("by_team", (q) => q.eq("teamId", team._id)).collect() }];
    }),
  );
  return visible.flat();
}

const issuesIn = (ctx: QueryCtx, state: Doc<"workflowStates">) =>
  ctx.db.query("issues").withIndex("by_team_status", (q) => q.eq("teamId", state.teamId).eq("status", state.name));

// ─── A cycle's burndown ──────────────────────────────────────────────

export const burndownData = query({
  args: {
    workspaceId: v.id("workspaces"),
    cycleId: v.id("cycles"),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId);

    const cycle = await ctx.db.get(args.cycleId);
    if (!cycle || cycle.workspaceId !== args.workspaceId) return null;

    const snapshots = await ctx.db
      .query("cycleSnapshots")
      .withIndex("by_cycle", (q) => q.eq("cycleId", args.cycleId))
      .collect();

    snapshots.sort((a, b) => a.date.localeCompare(b.date));

    // Compute ideal burndown line
    const totalDays = Math.ceil(
      (cycle.endDate - cycle.startDate) / (1000 * 60 * 60 * 24),
    );
    const startTotal = snapshots[0]?.totalIssues ?? 0;

    const idealLine: Array<{ date: string; remaining: number }> = [];
    for (let i = 0; i <= totalDays; i++) {
      const d = new Date(cycle.startDate + i * 24 * 60 * 60 * 1000);
      const dateStr = d.toISOString().split("T")[0];
      idealLine.push({
        date: dateStr,
        remaining: Math.round(startTotal * (1 - i / totalDays)),
      });
    }

    return {
      snapshots: snapshots.map((s) => ({
        date: s.date,
        remaining: s.remainingIssues,
        completed: s.completedIssues,
        total: s.totalIssues,
      })),
      idealLine,
      cycleName: cycle.name,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
    };
  },
});

// ─── Internal: Snapshot Active Cycles (Cron) ─────────────────────────

export const snapshotActiveCycles = internalMutation({
  args: {},
  handler: async (ctx) => {
    const allWorkspaces = await ctx.db.query("workspaces").collect();

    for (const workspace of allWorkspaces) {
      const activeCycle = await ctx.db
        .query("cycles")
        .withIndex("by_workspace_status", (q) =>
          q.eq("workspaceId", workspace._id).eq("status", "active"),
        )
        .first();

      if (!activeCycle) continue;

      const today = new Date().toISOString().split("T")[0];

      // Idempotency: skip if today's snapshot already exists
      const existing = await ctx.db
        .query("cycleSnapshots")
        .withIndex("by_cycle_date", (q) =>
          q.eq("cycleId", activeCycle._id).eq("date", today),
        )
        .first();

      if (existing) continue;

      const cycleIssues = await ctx.db
        .query("issues")
        .withIndex("by_cycle", (q) => q.eq("cycleId", activeCycle._id))
        .collect();
      const issues = cycleIssues.filter((i) => !i.isArchived && i.workspaceId === workspace._id); // as cycles.list counts them

      const teamIds = [...new Set(issues.map((i) => i.teamId))];
      const stateMap = await buildStateMap(ctx, teamIds);
      const stats = classifyIssues(issues, stateMap);

      await ctx.db.insert("cycleSnapshots", {
        cycleId: activeCycle._id,
        workspaceId: workspace._id,
        date: today,
        totalIssues: stats.total,
        completedIssues: stats.completed,
        cancelledIssues: stats.cancelled,
        remainingIssues: stats.remaining,
      });
    }
  },
});
