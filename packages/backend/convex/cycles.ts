/**
 * Cycle (sprint) management — workspace-scoped.
 *
 * Lifecycle: draft → active → completed.
 * Only one active cycle per workspace at a time.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { withWorkspaceAccess } from "./lib/auth";
import { workflowStateLookup } from "./lib/issueReads";
import type { WorkspaceRole } from "./lib/permissions";
import { filterVisibleIssues } from "./lib/visibility";

/** A cycle's issues, without archived ones, and what they add up to. */
async function issuesInCycle(ctx: QueryCtx, cycle: Doc<"cycles">) {
  const all = await ctx.db
    .query("issues")
    .withIndex("by_cycle", (q) => q.eq("cycleId", cycle._id))
    .collect();
  // Another workspace's issue can point here, and completing the cycle must not touch it.
  const issues = all.filter((i) => !i.isArchived && i.workspaceId === cycle.workspaceId);
  const stateOf = await workflowStateLookup(ctx, issues);
  const count = (type: Doc<"workflowStates">["type"]) => issues.filter((i) => stateOf(i)?.type === type).length;
  const completed = count("completed");
  const cancelled = count("cancelled");
  return {
    issues,
    stateOf,
    stats: { total: issues.length, completed, started: count("started"), cancelled, remaining: issues.length - completed - cancelled },
  };
}

// ─── Queries ───────────────────────────────────────────────────────────

/**
 * List all cycles for a workspace, ordered: active first, then draft, then completed (newest first).
 */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId);

    const cycles = await ctx.db
      .query("cycles")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Sort: active first, then draft, then completed (newest completedAt first)
    const statusOrder = { active: 0, draft: 1, completed: 2 };
    cycles.sort((a, b) => {
      const orderDiff = statusOrder[a.status] - statusOrder[b.status];
      if (orderDiff !== 0) return orderDiff;
      if (a.status === "completed") {
        return (b.completedAt ?? 0) - (a.completedAt ?? 0);
      }
      return a.startDate - b.startDate;
    });

    // Compute issue stats for each cycle
    const cyclesWithStats = await Promise.all(
      cycles.map(async (cycle) => ({ ...cycle, stats: (await issuesInCycle(ctx, cycle)).stats })),
    );

    return cyclesWithStats;
  },
});

/**
 * The cycle that is running in a workspace and what its issues add up to, or null.
 */
export const getActive = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId);

    const cycle = await ctx.db
      .query("cycles")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("status", "active"),
      )
      .first();
    return cycle && { ...cycle, stats: (await issuesInCycle(ctx, cycle)).stats };
  },
});

// ─── Mutations ─────────────────────────────────────────────────────────

/**
 * Create a new draft cycle.
 */
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    startDate: v.number(),
    endDate: v.number(),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });

    if (args.endDate <= args.startDate) {
      throw new ConvexError("End date must be after start date");
    }

    const cycleId = await ctx.db.insert("cycles", {
      workspaceId: args.workspaceId,
      name: args.name,
      status: "draft",
      startDate: args.startDate,
      endDate: args.endDate,
      creatorId: user._id,
    });

    return cycleId;
  },
});

/**
 * Start a draft cycle (transition draft → active).
 * Validates no other active cycle exists in the workspace.
 */
export const start = mutation({
  args: { cycleId: v.id("cycles") },
  handler: async (ctx, args) => {
    const cycle = await ctx.db.get(args.cycleId);
    if (!cycle) throw new ConvexError("Cycle not found");

    await withWorkspaceAccess(ctx, cycle.workspaceId, {
      requireRole: "member",
    });

    if (cycle.status !== "draft") {
      throw new ConvexError("Only draft cycles can be started");
    }

    // Check no other active cycle
    const activeCycle = await ctx.db
      .query("cycles")
      .withIndex("by_workspace_status", (q) =>
        q.eq("workspaceId", cycle.workspaceId).eq("status", "active"),
      )
      .first();

    if (activeCycle) {
      throw new ConvexError(
        `Cycle "${activeCycle.name}" is already active. Complete it first.`,
      );
    }

    await ctx.db.patch(args.cycleId, { status: "active" });
  },
});

/**
 * Complete an active cycle. All its unfinished issues go to the draft cycle
 * `moveToCycleId`, or back to the backlog when none is given. Refused when
 * there are any among them that the caller can't see.
 */
export const complete = mutation({
  args: {
    cycleId: v.id("cycles"),
    moveToCycleId: v.optional(v.id("cycles")),
  },
  handler: async (ctx, args) => {
    const cycle = await ctx.db.get(args.cycleId);
    if (!cycle) throw new ConvexError("Cycle not found");

    const { user, role } = await withWorkspaceAccess(ctx, cycle.workspaceId, {
      requireRole: "member",
    });

    if (cycle.status !== "active") {
      throw new ConvexError("Only active cycles can be completed");
    }

    if (args.moveToCycleId) {
      const next = await ctx.db.get(args.moveToCycleId);
      if (next?.status !== "draft" || next.workspaceId !== cycle.workspaceId) {
        throw new ConvexError("Target cycle must be a draft cycle");
      }
    }

    // Found here rather than sent by the caller, who may not see every team's issues.
    const { issues, stateOf, stats } = await issuesInCycle(ctx, cycle);
    const unfinished = issues.filter((issue) => !["completed", "cancelled"].includes(stateOf(issue)?.type ?? ""));
    if ((await filterVisibleIssues(ctx, unfinished, user, role)).length < unfinished.length) {
      throw new ConvexError("Some open issues are in teams or projects you can't see. Ask a workspace admin to complete this cycle");
    }

    // The last point of the burndown: once the unfinished issues are gone, nothing else says how many were left.
    const closing = {
      totalIssues: stats.total,
      completedIssues: stats.completed,
      cancelledIssues: stats.cancelled,
      remainingIssues: stats.remaining,
    };
    const date = new Date().toISOString().split("T")[0]!;
    const snapshot = await ctx.db
      .query("cycleSnapshots")
      .withIndex("by_cycle_date", (q) => q.eq("cycleId", cycle._id).eq("date", date))
      .first();
    if (snapshot) await ctx.db.patch(snapshot._id, closing);
    else await ctx.db.insert("cycleSnapshots", { cycleId: cycle._id, workspaceId: cycle.workspaceId, date, ...closing });

    for (const issue of unfinished) await ctx.db.patch(issue._id, { cycleId: args.moveToCycleId });

    await ctx.db.patch(args.cycleId, {
      status: "completed",
      completedAt: Date.now(),
    });
  },
});

/**
 * Update a cycle's name or dates. Only draft or active cycles can be edited.
 */
export const update = mutation({
  args: {
    cycleId: v.id("cycles"),
    name: v.optional(v.string()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const cycle = await ctx.db.get(args.cycleId);
    if (!cycle) throw new ConvexError("Cycle not found");

    await withWorkspaceAccess(ctx, cycle.workspaceId, {
      requireRole: "member",
    });

    if (cycle.status === "completed") {
      throw new ConvexError("Completed cycles cannot be edited");
    }

    if ((args.endDate ?? cycle.endDate) <= (args.startDate ?? cycle.startDate)) {
      throw new ConvexError("End date must be after start date");
    }

    const updates: Record<string, unknown> = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.startDate !== undefined) updates.startDate = args.startDate;
    if (args.endDate !== undefined) updates.endDate = args.endDate;

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.cycleId, updates);
    }
  },
});

/**
 * Delete a draft cycle. Active or completed cycles cannot be deleted.
 */
export const remove = mutation({
  args: { cycleId: v.id("cycles") },
  handler: async (ctx, args) => {
    const cycle = await ctx.db.get(args.cycleId);
    if (!cycle) throw new ConvexError("Cycle not found");

    await withWorkspaceAccess(ctx, cycle.workspaceId, {
      requireRole: "member",
    });

    if (cycle.status !== "draft") {
      throw new ConvexError("Only draft cycles can be deleted");
    }

    // Clear cycleId from any issues assigned to this cycle
    const issues = await ctx.db
      .query("issues")
      .withIndex("by_cycle", (q) => q.eq("cycleId", args.cycleId))
      .collect();

    for (const issue of issues) {
      await ctx.db.patch(issue._id, { cycleId: undefined });
    }

    await ctx.db.delete(args.cycleId);
  },
});

/** The issues, or a throw unless `user` can see every one of them and all are in the workspace. */
async function visibleIssuesOrThrow(ctx: QueryCtx, workspaceId: Id<"workspaces">, issueIds: Id<"issues">[], user: Doc<"users">, role: WorkspaceRole) {
  const issues = await Promise.all(issueIds.map((id) => ctx.db.get(id)));
  const inWorkspace = issues.filter((issue) => issue?.workspaceId === workspaceId) as Doc<"issues">[];
  const visible = await filterVisibleIssues(ctx, inWorkspace, user, role, { includeArchived: true });
  if (visible.length !== issueIds.length) throw new ConvexError("Issue not found");
  return visible;
}

/**
 * Add issues to a cycle (set cycleId on multiple issues).
 */
export const addIssues = mutation({
  args: {
    cycleId: v.id("cycles"),
    issueIds: v.array(v.id("issues")),
  },
  handler: async (ctx, args) => {
    const cycle = await ctx.db.get(args.cycleId);
    if (!cycle) throw new ConvexError("Cycle not found");

    const { user, role } = await withWorkspaceAccess(ctx, cycle.workspaceId, {
      requireRole: "member",
    });

    for (const issue of await visibleIssuesOrThrow(ctx, cycle.workspaceId, args.issueIds, user, role)) {
      await ctx.db.patch(issue._id, { cycleId: args.cycleId });
    }
  },
});

/**
 * Take issues out of whichever cycle each one is in (clear cycleId), all of them or none.
 */
export const removeIssues = mutation({
  args: { workspaceId: v.id("workspaces"), issueIds: v.array(v.id("issues")) },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "member",
    });
    for (const issue of await visibleIssuesOrThrow(ctx, args.workspaceId, args.issueIds, user, role)) {
      await ctx.db.patch(issue._id, { cycleId: undefined });
    }
  },
});
