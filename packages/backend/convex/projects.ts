/**
 * Project and milestone management.
 *
 * Projects group issues across teams and track progress via milestones.
 * Includes computed progress (% of linked issues in completed status)
 * and full milestone CRUD.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { withWorkspaceAccess, resolveAvatarUrl } from "./lib/auth";
import { deleteMilestone, insertMilestone, patchMilestone } from "./lib/milestones";
import type { WorkspaceRole } from "./lib/permissions";
import { canAccessProject, filterVisibleIssues, visibleProject, visibleProjectOrThrow } from "./lib/visibility";
import { slimIssueRows, workflowStateLookup } from "./lib/issueReads";

// ─── Helpers ──────────────────────────────────────────────────────────────

/**
 * How far a set of issues is. Cancelled ones are left out: there is nothing
 * left to do on them, and they were not done.
 */
function progressOf(issues: Doc<"issues">[], stateOf: Awaited<ReturnType<typeof workflowStateLookup>>) {
  const types = issues.map((issue) => stateOf(issue)?.type).filter((type) => type !== "cancelled");
  return {
    total: types.length,
    completed: types.filter((type) => type === "completed").length,
    inProgress: types.filter((type) => type === "started").length,
  };
}

/** A Project's issues the caller can see, what they add up to, and its milestones in order with the same counts. */
async function projectProgress(ctx: QueryCtx, projectId: Id<"projects">, user: Doc<"users">, role: WorkspaceRole) {
  const all = await ctx.db
    .query("issues")
    .withIndex("by_project", (q) => q.eq("projectId", projectId))
    .collect();
  const issues = await filterVisibleIssues(ctx, all, user, role);
  const stateOf = await workflowStateLookup(ctx, issues);
  const milestones = await projectMilestones(ctx, projectId);
  return {
    issueStats: progressOf(issues, stateOf),
    milestones: milestones.map((milestone) => {
      const { total, completed } = progressOf(issues.filter((i) => i.milestoneId === milestone._id), stateOf);
      return { ...milestone, issueCount: total, completedCount: completed };
    }),
  };
}

async function projectMilestones(ctx: QueryCtx, projectId: Id<"projects">) {
  const milestones = await ctx.db
    .query("milestones")
    .withIndex("by_project", (q) => q.eq("projectId", projectId))
    .collect();
  return milestones.sort((a, b) => a.sortOrder - b.sortOrder);
}

async function leadOf(ctx: QueryCtx, project: Doc<"projects">) {
  const lead = project.leadId ? await ctx.db.get(project.leadId) : null;
  return lead && { _id: lead._id, name: lead.name, email: lead.email, avatarUrl: await resolveAvatarUrl(ctx, lead) };
}

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List all projects in a workspace with computed progress.
 * Progress = percentage of linked issues in "completed" workflow state.
 */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);

    const allProjects = await ctx.db
      .query("projects")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Archived projects are hidden from the project list and dashboard
    const projects = allProjects.filter((p) => !p.isArchived);

    // Filter by visibility — private projects hidden from non-members
    const visibleProjects = [];
    for (const project of projects) {
      if (await canAccessProject(ctx, project, user._id, user.platformRole, role)) {
        visibleProjects.push(project);
      }
    }

    return await Promise.all(
      visibleProjects.map(async (project) => {
        const { issueStats, milestones } = await projectProgress(ctx, project._id, user, role);
        return {
          ...project,
          progress: issueStats.total > 0 ? Math.round((issueStats.completed / issueStats.total) * 100) : 0,
          issueCount: issueStats.total,
          completedIssueCount: issueStats.completed,
          startedIssueCount: issueStats.inProgress,
          milestones,
          lead: await leadOf(ctx, project),
        };
      }),
    );
  },
});

/**
 * Get a single project by ID with milestones and issue statistics. Null when
 * it is missing or private to the caller.
 */
export const getById = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const found = await visibleProject(ctx, args.projectId);
    if (!found) return null;
    const { project, user, role } = found;
    return { ...project, ...(await projectProgress(ctx, project._id, user, role)), lead: await leadOf(ctx, project) };
  },
});

/**
 * A Project board on the phone, one
 * Team at a time: the open-issue count per Team, the selected Team's slim rows
 * and its Workflow states in workflow order, and stats. Everything counts only
 * the issues the caller can see. `teamId` defaults to the Team with the most
 * open issues. Null when the Project is missing or private to the caller.
 */
export const getBoard = query({
  args: { projectId: v.id("projects"), teamId: v.optional(v.id("teams")) },
  handler: async (ctx, args) => {
    const found = await visibleProject(ctx, args.projectId);
    if (!found) return null;
    const { user, role } = found;

    const issues = await ctx.db
      .query("issues")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();
    const visible = await filterVisibleIssues(ctx, issues, user, role);
    visible.sort((a, b) => a.sortOrder - b.sortOrder || a._creationTime - b._creationTime);
    const rows = await slimIssueRows(ctx, visible);

    // Counted as progressOf does: cancelled issues are left out.
    const stats = { total: 0, completed: 0, inProgress: 0 };
    const teams = new Map<Id<"teams">, { _id: Id<"teams">; name?: string; openCount: number }>();
    for (const row of rows) {
      if (row.statusType !== "cancelled") stats.total++;
      if (row.statusType === "completed") stats.completed++;
      if (row.statusType === "started") stats.inProgress++;
      const team = teams.get(row.teamId) ?? { _id: row.teamId, name: row.teamName, openCount: 0 };
      // Open = not completed or cancelled; a state name the Team lacks counts as open.
      if (row.statusType !== "completed" && row.statusType !== "cancelled") team.openCount++;
      teams.set(row.teamId, team);
    }
    const teamList = [...teams.values()].sort(
      (a, b) => b.openCount - a.openCount || (a.name ?? "").localeCompare(b.name ?? ""),
    );

    const selectedTeamId = args.teamId ?? teamList[0]?._id ?? null;
    // Only a Team on the board gets its states, so a hidden Team's stay hidden.
    const states =
      selectedTeamId && teams.has(selectedTeamId)
        ? (
            await ctx.db
              .query("workflowStates")
              .withIndex("by_team", (q) => q.eq("teamId", selectedTeamId))
              .collect()
          ).sort((a, b) => a.position - b.position)
        : [];

    return {
      stats,
      teams: teamList,
      selectedTeamId,
      states,
      issues: rows.filter((row) => row.teamId === selectedTeamId),
    };
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

function checkDates(startDate?: number | null, targetDate?: number | null) {
  if (startDate && targetDate && targetDate < startDate) {
    throw new ConvexError("The target date can't be before the start date");
  }
}

/**
 * Create a new project. Requires member+ role.
 * Defaults: status = "planned", isPrivate = false.
 */
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.string(),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("planned"),
        v.literal("in_progress"),
        v.literal("paused"),
        v.literal("completed"),
        v.literal("cancelled"),
      ),
    ),
    leadId: v.optional(v.id("users")),
    startDate: v.optional(v.number()),
    targetDate: v.optional(v.number()),
    isPrivate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });
    checkDates(args.startDate, args.targetDate);

    const projectId = await ctx.db.insert("projects", {
      workspaceId: args.workspaceId,
      name: args.name,
      description: args.description,
      icon: args.icon,
      color: args.color,
      status: args.status ?? "planned",
      leadId: args.leadId,
      startDate: args.startDate,
      targetDate: args.targetDate,
      isPrivate: args.isPrivate ?? false,
      updatedAt: Date.now(),
    });

    return projectId;
  },
});

/**
 * Update a project. Requires member+ (or project lead).
 */
export const update = mutation({
  args: {
    projectId: v.id("projects"),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("planned"),
        v.literal("in_progress"),
        v.literal("paused"),
        v.literal("completed"),
        v.literal("cancelled"),
      ),
    ),
    // Null clears these three.
    leadId: v.optional(v.union(v.id("users"), v.null())),
    startDate: v.optional(v.union(v.number(), v.null())),
    targetDate: v.optional(v.union(v.number(), v.null())),
    isPrivate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new ConvexError("Project not found");
    }

    const { user, role } = await withWorkspaceAccess(
      ctx,
      project.workspaceId,
      { requireRole: "member" },
    );

    // Members can only update if they are the project lead
    if (
      role === "member" &&
      project.leadId !== user._id
    ) {
      throw new ConvexError(
        "Only the project lead, admins, or owners can update this project",
      );
    }

    // Only when a date changes: a project that already has them the wrong way round can still be renamed.
    if (args.startDate !== undefined || args.targetDate !== undefined) {
      checkDates(
        args.startDate === undefined ? project.startDate : args.startDate,
        args.targetDate === undefined ? project.targetDate : args.targetDate,
      );
    }

    const updates: Record<string, unknown> = {};

    if (args.name !== undefined) updates.name = args.name;
    if (args.description !== undefined) updates.description = args.description;
    if (args.icon !== undefined) updates.icon = args.icon;
    if (args.color !== undefined) updates.color = args.color;
    if (args.status !== undefined) updates.status = args.status;
    if (args.leadId !== undefined) updates.leadId = args.leadId ?? undefined;
    if (args.startDate !== undefined) updates.startDate = args.startDate ?? undefined;
    if (args.targetDate !== undefined) updates.targetDate = args.targetDate ?? undefined;
    if (args.isPrivate !== undefined) updates.isPrivate = args.isPrivate;

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = Date.now();
      await ctx.db.patch(args.projectId, updates);
    }

    return args.projectId;
  },
});

/**
 * Delete a project. Requires admin+ role.
 * Unlinks issues (sets projectId to undefined), deletes milestones.
 */
export const remove = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new ConvexError("Project not found");
    }

    await withWorkspaceAccess(ctx, project.workspaceId, {
      requireRole: "admin",
    });

    // Unlink all issues from this project
    const issues = await ctx.db
      .query("issues")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    await Promise.all(
      issues.map((issue) =>
        ctx.db.patch(issue._id, {
          projectId: undefined,
          milestoneId: undefined,
          updatedAt: Date.now(),
        }),
      ),
    );

    // Delete all milestones
    const milestones = await ctx.db
      .query("milestones")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    await Promise.all(milestones.map((m) => ctx.db.delete(m._id)));

    const updates = await ctx.db
      .query("projectUpdates")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();
    await Promise.all(updates.map((u) => ctx.db.delete(u._id)));

    // Delete the project
    await ctx.db.delete(args.projectId);

    return null;
  },
});

/**
 * Archive a project (soft-hide). Requires admin+ (owner or admin) role.
 * Archived projects are hidden from the project list and dashboard.
 */
export const archive = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new ConvexError("Project not found");
    }

    await withWorkspaceAccess(ctx, project.workspaceId, {
      requireRole: "admin",
    });

    await ctx.db.patch(args.projectId, {
      isArchived: true,
      updatedAt: Date.now(),
    });

    return null;
  },
});

/**
 * Unarchive a project. Requires admin+ (owner or admin) role.
 */
export const unarchive = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new ConvexError("Project not found");
    }

    await withWorkspaceAccess(ctx, project.workspaceId, {
      requireRole: "admin",
    });

    await ctx.db.patch(args.projectId, {
      isArchived: false,
      updatedAt: Date.now(),
    });

    return null;
  },
});

// ─── Milestone Functions ──────────────────────────────────────────────────

/**
 * Every milestone in the workspace the caller can see, each paired with its
 * project's name.
 *
 * A milestone belongs to one project, so its name alone does not identify it —
 * two projects may each have a "Phase 2". Milestones of private projects are
 * omitted: the issues are already hidden by the visibility pass in issues.list,
 * but a filter dropdown is a separate list and would otherwise name projects
 * the caller cannot open.
 */
export const listWorkspaceMilestones = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { user, role } = await withWorkspaceAccess(ctx, args.workspaceId);

    const milestones = await ctx.db
      .query("milestones")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const visibleProject = new Map<string, Doc<"projects"> | null>();
    const out: {
      _id: string;
      name: string;
      projectId: string;
      projectName: string;
      targetDate?: number;
    }[] = [];

    for (const milestone of milestones) {
      const key = String(milestone.projectId);
      let project = visibleProject.get(key);
      if (project === undefined) {
        const found = await ctx.db.get(milestone.projectId);
        const allowed =
          found &&
          (await canAccessProject(
            ctx,
            found,
            user._id,
            user.platformRole,
            role,
          ));
        project = allowed ? found : null;
        visibleProject.set(key, project);
      }
      if (!project) continue;

      out.push({
        _id: milestone._id,
        name: milestone.name,
        projectId: milestone.projectId,
        projectName: project.name,
        targetDate: milestone.targetDate,
      });
    }

    out.sort(
      (a, b) =>
        a.projectName.localeCompare(b.projectName) ||
        a.name.localeCompare(b.name),
    );
    return out;
  },
});

/** A project's milestones in order; none when the project is hidden from the caller. */
export const listMilestones = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => ((await visibleProject(ctx, args.projectId)) ? await projectMilestones(ctx, args.projectId) : []),
});

/**
 * Create a milestone for a project. Requires member+ role.
 * Sort order is calculated as max existing + 1000.
 */
export const createMilestone = mutation({
  args: {
    projectId: v.id("projects"),
    name: v.string(),
    targetDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { project } = await visibleProjectOrThrow(ctx, args.projectId, "member");

    return await insertMilestone(ctx, project, args.name, args.targetDate);
  },
});

/**
 * Update a milestone's name or target date.
 */
export const updateMilestone = mutation({
  args: {
    milestoneId: v.id("milestones"),
    name: v.optional(v.string()),
    targetDate: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    const milestone = await ctx.db.get(args.milestoneId);
    if (!milestone) {
      throw new ConvexError("Milestone not found");
    }

    await visibleProjectOrThrow(ctx, milestone.projectId, "member");

    await patchMilestone(ctx, milestone, { name: args.name, targetDate: args.targetDate });

    return args.milestoneId;
  },
});

/**
 * Delete a milestone. Unlinks any issues assigned to it.
 */
export const removeMilestone = mutation({
  args: { milestoneId: v.id("milestones") },
  handler: async (ctx, args) => {
    const milestone = await ctx.db.get(args.milestoneId);
    if (!milestone) {
      throw new ConvexError("Milestone not found");
    }

    await visibleProjectOrThrow(ctx, milestone.projectId, "member");

    await deleteMilestone(ctx, milestone);

    return null;
  },
});

// ─── Project Members ─────────────────────────────────────────────────────

/**
 * List members of a project with user details; none when the project is hidden
 * from the caller.
 */
export const listMembers = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    if (!(await visibleProject(ctx, args.projectId))) return [];

    const projectMembers = await ctx.db
      .query("projectMembers")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .collect();

    const members = await Promise.all(
      projectMembers.map(async (pm) => {
        const user = await ctx.db.get(pm.userId);
        return {
          _id: pm._id,
          userId: pm.userId,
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

    return members;
  },
});

/**
 * Add a user to a project. The user must be a workspace member.
 * Requires admin+, owner, or project lead.
 */
export const addMember = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new ConvexError("Project not found");
    }

    const { user, role } = await withWorkspaceAccess(
      ctx,
      project.workspaceId,
      { requireRole: "member" },
    );

    // Only admins, owners, or the project lead can add members
    if (role === "member" && project.leadId !== user._id) {
      throw new ConvexError(
        "Only admins, owners, or the project lead can manage project members",
      );
    }

    // Verify user is a workspace member
    const workspaceMembership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace_user", (q) =>
        q.eq("workspaceId", project.workspaceId).eq("userId", args.userId),
      )
      .unique();

    if (!workspaceMembership) {
      throw new ConvexError(
        "User must be a workspace member to join a project",
      );
    }

    // Check if already a project member
    const existing = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId),
      )
      .unique();

    if (existing) {
      throw new ConvexError("User is already a member of this project");
    }

    const memberId = await ctx.db.insert("projectMembers", {
      projectId: args.projectId,
      userId: args.userId,
    });

    return memberId;
  },
});

/**
 * Remove a user from a project.
 * Requires admin+, owner, or project lead.
 */
export const removeMember = mutation({
  args: {
    projectId: v.id("projects"),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) {
      throw new ConvexError("Project not found");
    }

    const { user, role } = await withWorkspaceAccess(
      ctx,
      project.workspaceId,
      { requireRole: "member" },
    );

    if (role === "member" && project.leadId !== user._id) {
      throw new ConvexError(
        "Only admins, owners, or the project lead can manage project members",
      );
    }

    const membership = await ctx.db
      .query("projectMembers")
      .withIndex("by_project_user", (q) =>
        q.eq("projectId", args.projectId).eq("userId", args.userId),
      )
      .unique();

    if (!membership) {
      throw new ConvexError("User is not a member of this project");
    }

    await ctx.db.delete(membership._id);

    return null;
  },
});
