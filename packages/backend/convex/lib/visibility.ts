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

/** After the visibility check, so what is hidden never answers "Insufficient permissions". */
function assertRole(role: WorkspaceRole, needed: WorkspaceRole = "viewer") {
  if (ROLE_LEVELS[role] < ROLE_LEVELS[needed]) throw new ConvexError(`Insufficient permissions: requires "${needed}" role`);
}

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
  assertRole(found.role, requireRole);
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

/**
 * An issue the signed-in user can see (workspace, then issueVisibility), or
 * null when it is missing or hidden from them. `isVisible` is for the other
 * issues of its workspace, archived ones included.
 */
export async function visibleIssue(ctx: QueryCtx, issueId: Id<"issues">) {
  const issue = await ctx.db.get(issueId);
  if (!issue) return null;
  const { user, role } = await withWorkspaceAccess(ctx, issue.workspaceId);
  const isVisible = issueVisibility(ctx, user, role, { includeArchived: true });
  return (await isVisible(issue)) ? { issue, user, role, isVisible } : null;
}

/** The same, or a throw. A hidden issue throws the same "Issue not found" as a missing one. */
export async function visibleIssueOrThrow(
  ctx: QueryCtx,
  issueId: Id<"issues">,
  options: { requireRole?: WorkspaceRole } = {},
) {
  const found = await visibleIssue(ctx, issueId);
  if (!found) throw new ConvexError("Issue not found");
  assertRole(found.role, options.requireRole);
  return found;
}

const PARTS = { attachments: "Attachment", checklists: "Checklist", comments: "Comment", issueRelations: "Relation" } as const;

/** Something that belongs to an issue, for a write: on a hidden issue it throws the same "Comment not found" as a missing one. */
export async function visiblePartOrThrow<T extends keyof typeof PARTS>(ctx: QueryCtx, table: T, id: Id<T>) {
  const part = (await ctx.db.get(id)) as (Doc<T> & { issueId: Id<"issues"> }) | null;
  const found = part && (await visibleIssue(ctx, part.issueId));
  if (!found) throw new ConvexError(`${PARTS[table]} not found`);
  assertRole(found.role, "member");
  return { ...found, part };
}

/** `issues` without the ID of a parent that `isVisible` hides. */
export async function withoutHiddenParents<T extends Doc<"issues">>(
  ctx: QueryCtx,
  isVisible: (issue: Doc<"issues">) => Promise<boolean>,
  issues: T[],
): Promise<T[]> {
  const parentIds = [...new Set(issues.flatMap((issue) => issue.parentIssueId ?? []))];
  const parents = (await Promise.all(parentIds.map((id) => ctx.db.get(id)))).filter((parent) => parent !== null);
  const shown = new Set((await onlyVisible(parents, isVisible)).map((parent) => parent._id));
  return issues.map((issue) =>
    issue.parentIssueId && !shown.has(issue.parentIssueId) ? { ...issue, parentIssueId: undefined } : issue,
  );
}

/**
 * What `userId` may see and do in a workspace, for a caller that has already
 * checked the workspace itself: the app, or a call made on their behalf (MCP,
 * the REST API, upload links). Someone no longer in it counts as a viewer. `issue` counts
 * archived issues and caches, so build one per call.
 */
export async function sightOf(ctx: QueryCtx, userId: Id<"users">, workspaceId: Id<"workspaces">) {
  const user = await ctx.db.get(userId);
  if (!user) throw new ConvexError("User not found");
  const role = (await workspaceRoleFor(ctx, user, workspaceId)) ?? "viewer";
  const team = (team: Doc<"teams">) => canAccessTeam(ctx, team, userId, user.platformRole, role);
  return {
    role,
    team,
    /**
     * A label or view of a Team is seen by who sees the Team. A deleted Team may have been private, so what it
     * left is for admins. The labels on an issue aren't checked with this: they are part of what it shows.
     */
    ofTeam: async ({ teamId }: { teamId?: Id<"teams"> }) => {
      const of = teamId && (await ctx.db.get(teamId));
      return of ? await team(of) : !teamId || ROLE_LEVELS[role] >= ROLE_LEVELS.admin;
    },
    project: (project: Doc<"projects">) => canAccessProject(ctx, project, userId, user.platformRole, role),
    issue: issueVisibility(ctx, user, role, { includeArchived: true }),
    /** Throws unless they hold this role or a higher one. */
    requireRole: (needed: WorkspaceRole) => assertRole(role, needed),
  };
}

/** The labels `userId` sees in a workspace, or in one of its Teams. */
export async function visibleLabels(ctx: QueryCtx, userId: Id<"users">, workspaceId: Id<"workspaces">, teamId?: Id<"teams">) {
  const labels = teamId
    ? await ctx.db.query("labels").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect()
    : await ctx.db.query("labels").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)).collect();
  // The Team may be another workspace's.
  return await onlyVisible(labels.filter((label) => label.workspaceId === workspaceId), (await sightOf(ctx, userId, workspaceId)).ofTeam);
}

/** visibleIssueOrThrow for a write made on behalf of `userId`. */
export async function assertIssueVisibleTo(ctx: QueryCtx, issue: Doc<"issues">, userId: Id<"users">) {
  const sight = await sightOf(ctx, userId, issue.workspaceId);
  if (!(await sight.issue(issue))) throw new ConvexError("Issue not found");
  // Again here, with the write: fetching a file or using an upload link takes long enough to lose the role.
  sight.requireRole("member");
  return sight;
}

/** `items` that pass a visibility check, in their original order. */
export async function onlyVisible<T>(items: T[], isVisible: (item: T) => Promise<boolean>): Promise<T[]> {
  const visible: T[] = [];
  // Sequential on purpose: parallel checks would all miss the cache.
  for (const item of items) if (await isVisible(item)) visible.push(item);
  return visible;
}

/** `issues` narrowed by issueVisibility, in their original order. */
export async function filterVisibleIssues(
  ctx: QueryCtx,
  issues: Doc<"issues">[],
  user: Doc<"users">,
  workspaceRole: WorkspaceRole,
  options: { includeArchived?: boolean } = {},
): Promise<Doc<"issues">[]> {
  return await onlyVisible(issues, issueVisibility(ctx, user, workspaceRole, options));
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
