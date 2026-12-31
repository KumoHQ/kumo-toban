/**
 * Team management within workspaces.
 *
 * Handles team CRUD, member management, and includes default workflow
 * state creation for new teams.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { deleteIssueNotifications } from "./activities";
import { withWorkspaceAccess, resolveAvatarUrl } from "./lib/auth";
import { ROLES, roleValidator } from "./lib/roles";
import { canAccessTeam, visibleTeam } from "./lib/visibility";
import { workflowFor } from "./lib/workspaceTemplates";
import { insertTeam } from "./workspaces";

// ─── Helpers ──────────────────────────────────────────────────────────────

const IDENTIFIER_REGEX = /^[A-Z][A-Z0-9]{1,4}$/;

function validateIdentifier(identifier: string): void {
  if (!IDENTIFIER_REGEX.test(identifier)) {
    throw new ConvexError(
      "Team identifier must be 2-5 uppercase alphanumeric characters starting with a letter",
    );
  }
}

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List all teams in a workspace with member counts.
 */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "viewer",
    });

    const teams = await ctx.db
      .query("teams")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Filter by visibility — private teams are hidden from non-members
    const visibleTeams = [];
    for (const team of teams) {
      if (await canAccessTeam(ctx, team, user._id, user.platformRole, role)) {
        visibleTeams.push(team);
      }
    }

    const teamsWithCounts = await Promise.all(
      visibleTeams.map(async (team) => {
        const members = await ctx.db
          .query("teamMembers")
          .withIndex("by_team", (q) => q.eq("teamId", team._id))
          .collect();

        return {
          ...team,
          memberCount: members.length,
        };
      }),
    );

    return teamsWithCounts;
  },
});

/**
 * Get a single team by ID with its members and workflow states. Null when it
 * is missing or private to the caller.
 */
export const getById = query({
  args: { teamId: v.id("teams") },
  handler: async (ctx, args) => {
    const team = await visibleTeam(ctx, args.teamId);
    if (!team) return null;

    // Fetch members with user details
    const teamMembers = await ctx.db
      .query("teamMembers")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    const members = await Promise.all(
      teamMembers.map(async (tm) => {
        const user = await ctx.db.get(tm.userId);
        return {
          _id: tm._id,
          userId: tm.userId,
          user: user
            ? {
                _id: user._id,
                name: user.name,
                email: user.email,
                avatarUrl: await resolveAvatarUrl(ctx, user),
              }
            : null,
        };
      }),
    );

    // Fetch workflow states ordered by position
    const workflowStates = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    workflowStates.sort((a, b) => a.position - b.position);

    // Count issues for this team
    const issues = await ctx.db
      .query("issues")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    return {
      ...team,
      members,
      // `issueCount` leaves archived issues out, as the team's list does.
      workflowStates: workflowStates.map((state) => ({
        ...state,
        issueCount: issues.filter((i) => i.status === state.name && !i.isArchived).length,
      })),
      issueCount: issues.length,
    };
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Create a new team, with a workflow state for each Role in `roles`.
 * Requires admin+ role.
 */
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    identifier: v.string(),
    isPrivate: v.optional(v.boolean()),
    roles: v.optional(v.array(roleValidator)),
  },
  handler: async (ctx, { roles, ...args }) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    validateIdentifier(args.identifier);

    // Check identifier uniqueness within workspace
    const existing = await ctx.db
      .query("teams")
      .withIndex("by_workspace_identifier", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("identifier", args.identifier),
      )
      .unique();

    if (existing) {
      throw new ConvexError(`${existing.name} already has the short name ${args.identifier}`);
    }

    return await insertTeam(ctx, args, user._id, workflowFor(roles ?? ROLES));
  },
});

/**
 * Update team settings. Requires admin+ role on the team's workspace.
 */
export const update = mutation({
  args: {
    teamId: v.id("teams"),
    name: v.optional(v.string()),
    isPrivate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const team = await ctx.db.get(args.teamId);
    if (!team) {
      throw new ConvexError("Team not found");
    }

    await withWorkspaceAccess(ctx, team.workspaceId, {
      requireRole: "admin",
    });

    const updates: Record<string, string | boolean> = {};

    if (args.name !== undefined) {
      updates.name = args.name;
    }
    if (args.isPrivate !== undefined) {
      updates.isPrivate = args.isPrivate;
    }

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.teamId, updates);
    }

    return args.teamId;
  },
});

/**
 * Add a user to a team. The user must already be a workspace member.
 * Requires admin+ role.
 */
export const addMember = mutation({
  args: {
    teamId: v.id("teams"),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const team = await ctx.db.get(args.teamId);
    if (!team) {
      throw new ConvexError("Team not found");
    }

    await withWorkspaceAccess(ctx, team.workspaceId, {
      requireRole: "admin",
    });

    // Verify user is a workspace member
    const workspaceMembership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace_user", (q) =>
        q.eq("workspaceId", team.workspaceId).eq("userId", args.userId),
      )
      .unique();

    if (!workspaceMembership) {
      throw new ConvexError("User must be a workspace member to join a team");
    }

    // Check if already a team member
    const existing = await ctx.db
      .query("teamMembers")
      .withIndex("by_team_user", (q) =>
        q.eq("teamId", args.teamId).eq("userId", args.userId),
      )
      .unique();

    if (existing) {
      throw new ConvexError("User is already a member of this team");
    }

    const teamMemberId = await ctx.db.insert("teamMembers", {
      teamId: args.teamId,
      userId: args.userId,
    });

    return teamMemberId;
  },
});

/**
 * Remove a user from a team. Requires admin+ role.
 */
export const removeMember = mutation({
  args: {
    teamId: v.id("teams"),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const team = await ctx.db.get(args.teamId);
    if (!team) {
      throw new ConvexError("Team not found");
    }

    await withWorkspaceAccess(ctx, team.workspaceId, {
      requireRole: "admin",
    });

    const membership = await ctx.db
      .query("teamMembers")
      .withIndex("by_team_user", (q) =>
        q.eq("teamId", args.teamId).eq("userId", args.userId),
      )
      .unique();

    if (!membership) {
      throw new ConvexError("User is not a member of this team");
    }

    await ctx.db.delete(membership._id);

    return null;
  },
});

/**
 * Delete a team and all associated data (members, workflow states).
 * If transferToTeamId is provided, issues are moved to that team
 * (assigned the target team's default workflow state and new numbers).
 * Otherwise, issues and all their related data are deleted.
 * Requires admin+ role. Cannot delete the last team in a workspace.
 */
export const remove = mutation({
  args: {
    teamId: v.id("teams"),
    transferToTeamId: v.optional(v.id("teams")),
  },
  handler: async (ctx, args) => {
    const team = await ctx.db.get(args.teamId);
    if (!team) {
      throw new ConvexError("Team not found");
    }

    await withWorkspaceAccess(ctx, team.workspaceId, {
      requireRole: "admin",
    });

    // Prevent deleting the last team
    const allTeams = await ctx.db
      .query("teams")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", team.workspaceId))
      .collect();

    if (allTeams.length <= 1) {
      throw new ConvexError("Cannot delete the last team in a workspace");
    }

    // Get all issues belonging to this team
    const issues = await ctx.db
      .query("issues")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();

    if (args.transferToTeamId) {
      // ── Transfer issues to target team ──────────────────────────────
      if (args.transferToTeamId === args.teamId) {
        throw new ConvexError("Cannot transfer issues to the same team");
      }

      const targetTeam = await ctx.db.get(args.transferToTeamId);
      if (!targetTeam || targetTeam.workspaceId !== team.workspaceId) {
        throw new ConvexError("Target team not found in this workspace");
      }

      // Find default workflow state in target team
      const defaultState = await ctx.db
        .query("workflowStates")
        .withIndex("by_team", (q) => q.eq("teamId", args.transferToTeamId!))
        .filter((q) => q.eq(q.field("isDefault"), true))
        .first();
      const newStatus = defaultState ? defaultState.name : "Backlog";

      // Issues keep their number and identifier through the transfer — see
      // moveToTeam and docs/adr/0001.
      for (const issue of issues) {
        await ctx.db.patch(issue._id, {
          teamId: args.transferToTeamId!,
          status: newStatus,
        });
      }
    } else {
      // ── Delete all issues with cascade ──────────────────────────────
      for (const issue of issues) {
        const issueLabels = await ctx.db
          .query("issueLabels")
          .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
          .collect();
        await Promise.all(issueLabels.map((il) => ctx.db.delete(il._id)));

        const relationsFrom = await ctx.db
          .query("issueRelations")
          .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
          .collect();
        const relationsTo = await ctx.db
          .query("issueRelations")
          .withIndex("by_related", (q) => q.eq("relatedIssueId", issue._id))
          .collect();
        await Promise.all(
          [...relationsFrom, ...relationsTo].map((r) => ctx.db.delete(r._id)),
        );

        const comments = await ctx.db
          .query("comments")
          .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
          .collect();
        await Promise.all(comments.map((c) => ctx.db.delete(c._id)));

        const activities = await ctx.db
          .query("activities")
          .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
          .collect();
        await Promise.all(activities.map((a) => ctx.db.delete(a._id)));

        const subscriptions = await ctx.db
          .query("issueSubscriptions")
          .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
          .collect();
        await Promise.all(subscriptions.map((s) => ctx.db.delete(s._id)));

        await deleteIssueNotifications(ctx, issue._id);

        const checklists = await ctx.db
          .query("checklists")
          .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
          .collect();
        await Promise.all(checklists.map((c) => ctx.db.delete(c._id)));

        const attachments = await ctx.db
          .query("attachments")
          .withIndex("by_issue", (q) => q.eq("issueId", issue._id))
          .collect();
        await Promise.all(
          attachments.map(async (a) => {
            if (a.storageId) await ctx.storage.delete(a.storageId);
            await ctx.db.delete(a._id);
          }),
        );

        await ctx.db.delete(issue._id);
      }
    }

    // Delete team members
    const teamMembers = await ctx.db
      .query("teamMembers")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();
    await Promise.all(teamMembers.map((tm) => ctx.db.delete(tm._id)));

    // Delete workflow states
    const states = await ctx.db
      .query("workflowStates")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .collect();
    await Promise.all(states.map((s) => ctx.db.delete(s._id)));

    // Delete the team
    await ctx.db.delete(args.teamId);

    return null;
  },
});

// ─── Internal Queries ────────────────────────────────────────────────────────
