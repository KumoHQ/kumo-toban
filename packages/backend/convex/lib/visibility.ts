/**
 * Visibility helpers for enforcing team and project privacy.
 *
 * Private teams and projects are only visible to:
 * - Superadmins and staff (platform-level access)
 * - Workspace admins and owners (workspace-level access)
 * - Explicit members of the team or project
 * - Project leads (for projects only)
 *
 * Public teams and projects are visible to all workspace members.
 */

import { ConvexError } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { withWorkspaceAccess, workspaceRoleFor } from "./auth";
import type { WorkspaceRole } from "./permissions";
import { ROLE_LEVELS } from "./permissions";
import { isStaff } from "./platformRoles";

// ─── Team Visibility ──────────────────────────────────────────────────────

/**
 * Checks whether a user can see a given team.
 *
 * Access is granted if any of these conditions are true:
 * 1. The team is public (`isPrivate === false`).
 * 2. The user is staff or a superadmin.
 * 3. The user has a workspace role of `admin` or `owner`.
 * 4. The user is an explicit member of the team.
 */
export async function canAccessTeam(
  ctx: QueryCtx,
  team: Doc<"teams">,
  userId: Id<"users">,
  platformRole: string,
  workspaceRole: WorkspaceRole,
): Promise<boolean> {
  // Public teams are visible to everyone in the workspace
  if (!team.isPrivate) {
    return true;
  }

  // Staff can see everything
  if (isStaff(platformRole)) {
    return true;
  }

  // Workspace-level access: admins and owners can see all teams
  if (ROLE_LEVELS[workspaceRole] >= ROLE_LEVELS["admin"]) {
    return true;
  }

  // Explicit membership check
  const membership = await ctx.db
    .query("teamMembers")
    .withIndex("by_team_user", (q) =>
      q.eq("teamId", team._id).eq("userId", userId),
    )
    .unique();

  return membership !== null;
}

/** A Team the signed-in user can see, or null when it is missing or private to them. */
export async function visibleTeam(ctx: QueryCtx, teamId: Id<"teams">): Promise<Doc<"teams"> | null> {
  const team = await ctx.db.get(teamId);
  if (!team) return null;
  const { user, role } = await withWorkspaceAccess(ctx, team.workspaceId);
  return (await canAccessTeam(ctx, team, user._id, user.platformRole, role)) ? team : null;
}

// ─── Project Visibility ───────────────────────────────────────────────────

/**
 * Checks whether a user can see a given project.
 *
 * Access is granted if any of these conditions are true:
 * 1. The project is public (`isPrivate === false`).
 * 2. The user is staff or a superadmin.
 * 3. The user has a workspace role of `admin` or `owner`.
 * 4. The user is the project lead.
 * 5. The user is an explicit member of the project.
 */
export async function canAccessProject(
  ctx: QueryCtx,
  project: Doc<"projects">,
  userId: Id<"users">,
  platformRole: string,
  workspaceRole: WorkspaceRole,
): Promise<boolean> {
  // Public projects are visible to everyone in the workspace
  if (!project.isPrivate) {
    return true;
  }

  // Staff can see everything
  if (isStaff(platformRole)) {
    return true;
  }

  // Workspace-level access: admins and owners can see all projects
  if (ROLE_LEVELS[workspaceRole] >= ROLE_LEVELS["admin"]) {
    return true;
  }

  // Project lead always has access to their own project
  if (project.leadId === userId) {
    return true;
  }

  // Explicit membership check
  const membership = await ctx.db
    .query("projectMembers")
    .withIndex("by_project_user", (q) =>
      q.eq("projectId", project._id).eq("userId", userId),
    )
    .unique();

  return membership !== null;
}

/** A Project the signed-in user can see, or null when it is missing or private to them. */
export async function visibleProject(
  ctx: QueryCtx,
  projectId: Id<"projects">,
): Promise<{ project: Doc<"projects">; user: Doc<"users">; role: WorkspaceRole } | null> {
  const project = await ctx.db.get(projectId);
  if (!project) return null;
  const { user, role } = await withWorkspaceAccess(ctx, project.workspaceId);
  return (await canAccessProject(ctx, project, user._id, user.platformRole, role)) ? { project, user, role } : null;
}

/** The same for a write: a hidden Project throws the same "Project not found" as a missing one. */
export async function visibleProjectOrThrow(ctx: QueryCtx, projectId: Id<"projects">, requireRole: WorkspaceRole) {
  const found = await visibleProject(ctx, projectId);
  if (!found) throw new ConvexError("Project not found");
  if (ROLE_LEVELS[found.role] < ROLE_LEVELS[requireRole]) {
    throw new ConvexError(`Insufficient permissions: requires "${requireRole}" role`);
  }
  return found;
}

// ─── Issue Visibility ─────────────────────────────────────────────────────

/**
 * The rule every issue list applies (issues.list, listMine, search, project
 * boards): hide archived issues unless asked, then issues in a Team or Project
 * the user can't access. A missing Team or Project counts as visible. Returns
 * a predicate that caches each Team and Project check, so build one per call.
 */
export function issueVisibility(
  ctx: QueryCtx,
  user: Doc<"users">,
  workspaceRole: WorkspaceRole,
  options: { includeArchived?: boolean } = {},
): (issue: Doc<"issues">) => Promise<boolean> {
  const teams = new Map<Id<"teams">, boolean>();
  const projects = new Map<Id<"projects">, boolean>();
  return async (issue) => {
    if (issue.isArchived && !options.includeArchived) return false;

    let teamVisible = teams.get(issue.teamId);
    if (teamVisible === undefined) {
      const team = await ctx.db.get(issue.teamId);
      teamVisible = team ? await canAccessTeam(ctx, team, user._id, user.platformRole, workspaceRole) : true;
      teams.set(issue.teamId, teamVisible);
    }
    if (!teamVisible || !issue.projectId) return teamVisible;

    let projectVisible = projects.get(issue.projectId);
    if (projectVisible === undefined) {
      const project = await ctx.db.get(issue.projectId);
      projectVisible = project ? await canAccessProject(ctx, project, user._id, user.platformRole, workspaceRole) : true;
      projects.set(issue.projectId, projectVisible);
    }
    return projectVisible;
  };
}

/** The one issue check: issueVisibility for `user` with `role`, archived issues counting. */
async function throwUnlessVisible(
  ctx: QueryCtx,
  issue: Doc<"issues">,
  user: Doc<"users">,
  role: WorkspaceRole,
): Promise<void> {
  if (!(await issueVisibility(ctx, user, role, { includeArchived: true })(issue))) {
    throw new ConvexError("Issue not found");
  }
}

/**
 * Throws unless the signed-in user can see the issue (workspace, then
 * issueVisibility) and, when given, holds `requireRole`. A hidden issue throws
 * the same "Issue not found" as a missing one.
 */
export async function visibleIssueOrThrow(
  ctx: QueryCtx,
  issueId: Id<"issues">,
  options: { requireRole?: WorkspaceRole } = {},
): Promise<{ issue: Doc<"issues">; user: Doc<"users">; role: WorkspaceRole }> {
  const issue = await ctx.db.get(issueId);
  if (!issue) throw new ConvexError("Issue not found");
  const { user, role } = await withWorkspaceAccess(ctx, issue.workspaceId);
  await throwUnlessVisible(ctx, issue, user, role);
  // After the visibility check, so a hidden issue never answers "Insufficient permissions".
  const { requireRole } = options;
  if (requireRole && ROLE_LEVELS[role] < ROLE_LEVELS[requireRole]) {
    throw new ConvexError(`Insufficient permissions: requires "${requireRole}" role`);
  }
  return { issue, user, role };
}

/**
 * The same check for an internal write made on behalf of `userId` (MCP, the
 * REST API, upload links), whose caller has already checked the workspace.
 */
export async function assertIssueVisibleTo(ctx: QueryCtx, issue: Doc<"issues">, userId: Id<"users">): Promise<void> {
  const user = await ctx.db.get(userId);
  if (!user) throw new ConvexError("Issue not found");
  const role = (await workspaceRoleFor(ctx, user, issue.workspaceId)) ?? "viewer";
  await throwUnlessVisible(ctx, issue, user, role);
  // Again here, with the write: fetching a file or using an upload link takes long enough to lose the role.
  if (role === "viewer") throw new ConvexError('Insufficient permissions: requires "member" role');
}

/** `issues` narrowed by issueVisibility, in their original order. */
export async function filterVisibleIssues(
  ctx: QueryCtx,
  issues: Doc<"issues">[],
  user: Doc<"users">,
  workspaceRole: WorkspaceRole,
  options: { includeArchived?: boolean } = {},
): Promise<Doc<"issues">[]> {
  const isVisible = issueVisibility(ctx, user, workspaceRole, options);
  const visible: Doc<"issues">[] = [];
  // Sequential on purpose: parallel checks would all miss the cache.
  for (const issue of issues) if (await isVisible(issue)) visible.push(issue);
  return visible;
}

// ─── Dashboard Visibility ─────────────────────────────────────────────────

/**
 * Workspaces to keep off this user's cross-workspace dashboard: the ones a
 * superadmin marked private (`hiddenFromDashboard`) that the user is not a
 * member of. Superadmins see everything. Dashboard only — staff can still
 * open the workspace itself.
 */
export async function hiddenDashboardWorkspaceIds(
  ctx: QueryCtx,
  user: Doc<"users">,
): Promise<Set<Id<"workspaces">>> {
  if (user.platformRole === "superadmin") return new Set();
  const hidden = (await ctx.db.query("workspaces").collect()).filter((w) => w.hiddenFromDashboard);
  if (hidden.length === 0) return new Set();
  const memberships = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .collect();
  const memberOf = new Set(memberships.map((m) => m.workspaceId));
  return new Set(hidden.filter((w) => !memberOf.has(w._id)).map((w) => w._id));
}

// ─── Workspace Lists ──────────────────────────────────────────────────────

/**
 * The workspaces a person's workspace list shows: every one for superadmins and
 * staff, their memberships for everyone else, never archived ones.
 */
export async function listedWorkspaces(
  ctx: QueryCtx,
  user: Doc<"users">,
): Promise<Doc<"workspaces">[]> {
  let workspaces: Doc<"workspaces">[];
  if (isStaff(user.platformRole)) {
    workspaces = await ctx.db.query("workspaces").collect();
  } else {
    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    const results = await Promise.all(memberships.map((m) => ctx.db.get(m.workspaceId)));
    workspaces = results.filter((ws): ws is Doc<"workspaces"> => ws !== null);
  }
  return workspaces.filter((ws) => !ws.isArchived);
}

/**
 * The workspaces a person can open on the phone:
 * the web list minus hidden workspaces they aren't a member of. Unlike
 * hiddenDashboardWorkspaceIds, superadmins don't see those either.
 */
export async function phoneWorkspaces(
  ctx: QueryCtx,
  user: Doc<"users">,
): Promise<Doc<"workspaces">[]> {
  const memberships = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .collect();
  const memberOf = new Set(memberships.map((m) => m.workspaceId));
  return (await listedWorkspaces(ctx, user)).filter(
    (ws) => !ws.hiddenFromDashboard || memberOf.has(ws._id),
  );
}
