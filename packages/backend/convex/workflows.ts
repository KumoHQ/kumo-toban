/**
 * Workflow state management for teams.
 *
 * Each team has an ordered set of workflow states that define the issue
 * lifecycle. States have types (unstarted, started, completed, cancelled)
 * and exactly one state is marked as the default for new issues.
 */

import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, query, mutation } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { withWorkspaceAccess } from "./lib/auth";
import { roleValidator } from "./lib/roles";
import { visibleTeam } from "./lib/visibility";

type StateType = Doc<"workflowStates">["type"];

/** What the phone colours a state by when nobody has picked a colour. The web draws a mark instead. */
const TYPE_COLORS: Record<StateType, string> = { unstarted: "#6B7280", started: "#F59E0B", completed: "#10B981", cancelled: "#EF4444" };

/**
 * `name` trimmed, or a throw when it is empty or another state of the Team has
 * it. Issues point at their state by name, so two of a kind would be one.
 */
async function checkedName(ctx: MutationCtx, teamId: Id<"teams">, name: string, self?: Id<"workflowStates">): Promise<string> {
  const trimmed = name.trim();
  if (!trimmed) throw new ConvexError("Give the state a name");
  const states = await ctx.db.query("workflowStates").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect();
  const taken = states.find((s) => s._id !== self && s.name.toLowerCase() === trimmed.toLowerCase());
  if (taken) throw new ConvexError(`This team already has a state called "${taken.name}"`);
  return trimmed;
}

/** Throws unless the Team can still start and finish work once `state` is gone, or is of `nextType`. */
async function assertStillWorks(ctx: MutationCtx, state: Doc<"workflowStates">, nextType?: StateType) {
  const states = await ctx.db.query("workflowStates").withIndex("by_team", (q) => q.eq("teamId", state.teamId)).collect();
  const types = states.map((s) => (s._id === state._id ? nextType : s.type));
  if (!types.includes("unstarted")) throw new ConvexError("A team needs at least one state that counts as not started");
  if (!types.includes("completed")) throw new ConvexError("A team needs at least one state that counts as finished");
}

/** How many issues one mutation takes along to a new name. A finished state can hold thousands. */
const RENAME_BATCH = 500;

/** Takes the issues of a renamed state along to its new name, the rest of a long list in jobs of their own. */
async function carryIssues(ctx: MutationCtx, state: Doc<"workflowStates">, from: string, to: string) {
  const issues = await ctx.db
    .query("issues")
    .withIndex("by_team_status", (q) => q.eq("teamId", state.teamId).eq("status", from))
    .take(RENAME_BATCH);
  for (const issue of issues) await ctx.db.patch(issue._id, { status: to });
  if (issues.length === RENAME_BATCH) await ctx.scheduler.runAfter(0, internal.workflows.carryRest, { stateId: state._id, from });
}

export const carryRest = internalMutation({
  args: { stateId: v.id("workflowStates"), from: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const state = await ctx.db.get(args.stateId);
    // The name it has by now: it may have been renamed again.
    if (state && state.name !== args.from) await carryIssues(ctx, state, args.from, state.name);
  },
});

/** Takes the issues in a state, and the saved views that filter by it, along to its new name. */
async function carryName(ctx: MutationCtx, state: Doc<"workflowStates">, name: string) {
  await carryIssues(ctx, state, state.name, name);

  const states = await ctx.db.query("workflowStates").withIndex("by_workspace", (q) => q.eq("workspaceId", state.workspaceId)).collect();
  const sharedName = states.some((s) => s._id !== state._id && s.name === state.name);
  const views = await ctx.db.query("views").withIndex("by_workspace", (q) => q.eq("workspaceId", state.workspaceId)).collect();
  for (const view of views) {
    if ((view.teamId && view.teamId !== state.teamId) || !view.filters.status.includes(state.name)) continue;
    // A view across teams still means the other teams' states of the old name.
    const keepsOld = !view.teamId && sharedName;
    const status = view.filters.status.flatMap((s) => (s !== state.name ? [s] : keepsOld ? [s, name] : [name]));
    await ctx.db.patch(view._id, { filters: { ...view.filters, status: [...new Set(status)] } });
  }
}

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List all workflow states for a team, ordered by position. None when the team
 * is missing or private to the caller.
 */
export const listByTeam = query({
  args: { teamId: v.id("teams") },
  handler: async (ctx, args) => {
    if (!(await visibleTeam(ctx, args.teamId))) return [];

    const states = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    states.sort((a, b) => a.position - b.position);

    return states;
  },
});

/**
 * List workflow states for multiple teams in a single query.
 * Returns states grouped by team ID, each array ordered by position.
 * Used by the dashboard swimlane board to avoid N+1 queries.
 * A team private to the caller comes back without states.
 */
export const listByTeams = query({
  args: { teamIds: v.array(v.id("teams")) },
  handler: async (ctx, args) => {
    if (args.teamIds.length === 0) return [];

    const allStates = await Promise.all(
      args.teamIds.map(async (teamId) => {
        if (!(await visibleTeam(ctx, teamId))) return { teamId, states: [] };
        const states = await ctx.db
          .query("workflowStates")
          .withIndex("by_team", (q) => q.eq("teamId", teamId))
          .collect();
        states.sort((a, b) => a.position - b.position);
        return { teamId, states };
      }),
    );

    return allStates;
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Create a new workflow state for a team.
 * Position is set to max existing position + 1.
 * Requires admin+ role.
 */
export const create = mutation({
  args: {
    teamId: v.id("teams"),
    name: v.string(),
    color: v.optional(v.string()),
    type: v.union(
      v.literal("unstarted"),
      v.literal("started"),
      v.literal("completed"),
      v.literal("cancelled"),
    ),
    role: v.optional(roleValidator),
  },
  handler: async (ctx, args) => {
    const team = await ctx.db.get(args.teamId);
    if (!team) {
      throw new ConvexError("Team not found");
    }

    await withWorkspaceAccess(ctx, team.workspaceId, {
      requireRole: "admin",
    });

    const name = await checkedName(ctx, args.teamId, args.name);

    // Determine next position
    const existingStates = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    const maxPosition = existingStates.reduce(
      (max, s) => Math.max(max, s.position),
      -1,
    );

    const stateId = await ctx.db.insert("workflowStates", {
      teamId: args.teamId,
      workspaceId: team.workspaceId,
      name,
      color: args.color ?? TYPE_COLORS[args.type],
      type: args.type,
      position: maxPosition + 1,
      isDefault: false,
      role: args.role,
    });

    return stateId;
  },
});

/**
 * Update a workflow state's name, color, type, or Role (null: nobody has its issues).
 * Its issues, and saved views that filter by it, follow a new name.
 * Requires admin+ role.
 */
export const update = mutation({
  args: {
    stateId: v.id("workflowStates"),
    name: v.optional(v.string()),
    color: v.optional(v.string()),
    type: v.optional(
      v.union(
        v.literal("unstarted"),
        v.literal("started"),
        v.literal("completed"),
        v.literal("cancelled"),
      ),
    ),
    role: v.optional(v.union(roleValidator, v.null())),
  },
  handler: async (ctx, args) => {
    const state = await ctx.db.get(args.stateId);
    if (!state) {
      throw new ConvexError("Workflow state not found");
    }

    await withWorkspaceAccess(ctx, state.workspaceId, {
      requireRole: "admin",
    });

    const updates: Partial<Doc<"workflowStates">> = {};

    if (args.name !== undefined && args.name !== state.name) {
      updates.name = await checkedName(ctx, state.teamId, args.name, state._id);
      await carryName(ctx, state, updates.name);
      updates.formerNames = [...(state.formerNames ?? []), { name: state.name, until: Date.now() }];
    }
    if (args.color !== undefined) {
      updates.color = args.color;
    }
    if (args.type !== undefined && args.type !== state.type) {
      await assertStillWorks(ctx, state, args.type);
      updates.type = args.type;
    }
    if (args.role !== undefined) {
      // Patching a key to undefined removes the field.
      updates.role = args.role ?? undefined;
    }

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.stateId, updates);
    }

    return args.stateId;
  },
});

/**
 * Reorder workflow states for a team.
 * Accepts an array of state IDs in the desired order and updates
 * each state's position field accordingly.
 * Requires admin+ role.
 */
export const reorder = mutation({
  args: {
    teamId: v.id("teams"),
    orderedIds: v.array(v.id("workflowStates")),
  },
  handler: async (ctx, args) => {
    const team = await ctx.db.get(args.teamId);
    if (!team) {
      throw new ConvexError("Team not found");
    }

    await withWorkspaceAccess(ctx, team.workspaceId, {
      requireRole: "admin",
    });

    // Validate all IDs belong to this team
    const existingStates = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    const existingIds = new Set(existingStates.map((s) => s._id));

    for (const id of args.orderedIds) {
      if (!existingIds.has(id)) {
        throw new ConvexError(
          `Workflow state ${id} does not belong to this team`,
        );
      }
    }

    // Update positions
    await Promise.all(
      args.orderedIds.map((id, index) =>
        ctx.db.patch(id, { position: index }),
      ),
    );

    return null;
  },
});

/**
 * Delete a workflow state.
 * Requires admin+ role.
 *
 * Refused while issues are in it, when new issues start in it, and when the
 * team would be left without a state to start in or finish in.
 */
export const remove = mutation({
  args: { stateId: v.id("workflowStates") },
  handler: async (ctx, args) => {
    const state = await ctx.db.get(args.stateId);
    if (!state) {
      throw new ConvexError("Workflow state not found");
    }

    await withWorkspaceAccess(ctx, state.workspaceId, {
      requireRole: "admin",
    });

    if (state.isDefault) throw new ConvexError("New issues start in this state. Choose another one for them first");

    const inState = () =>
      ctx.db.query("issues").withIndex("by_team_status", (q) => q.eq("teamId", state.teamId).eq("status", state.name));
    if (await inState().first()) {
      // The team's list hides archived issues, so say when only those are in the way.
      const open = await inState().filter((q) => q.neq(q.field("isArchived"), true)).first();
      throw new ConvexError(
        open
          ? "There are issues in this state. Move them to another one first"
          : "There are archived issues in this state. Show archived issues in the team's list and move them first",
      );
    }

    await assertStillWorks(ctx, state);
    await ctx.db.delete(args.stateId);

    return null;
  },
});

/**
 * Set a workflow state as the default for its team.
 * Clears isDefault on all other states in the team, then sets it on the target.
 * Requires admin+ role.
 */
export const setDefault = mutation({
  args: { stateId: v.id("workflowStates") },
  handler: async (ctx, args) => {
    const state = await ctx.db.get(args.stateId);
    if (!state) {
      throw new ConvexError("Workflow state not found");
    }

    await withWorkspaceAccess(ctx, state.workspaceId, {
      requireRole: "admin",
    });

    // Clear isDefault on all other states for this team
    const allStates = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", state.teamId))
      .collect();

    await Promise.all(
      allStates.map((s) => {
        if (s._id === args.stateId) {
          return ctx.db.patch(s._id, { isDefault: true });
        }
        if (s.isDefault) {
          return ctx.db.patch(s._id, { isDefault: false });
        }
        return Promise.resolve();
      }),
    );

    return args.stateId;
  },
});
