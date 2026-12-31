/**
 * Permission matrix and role-based access control for workspace operations.
 *
 * Defines what each workspace role (viewer, member, admin, owner) can do
 * across every resource type in the system.
 */

import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { isStaff } from "./platformRoles";

// ─── Role Hierarchy ────────────────────────────────────────────────────────

export type WorkspaceRole = "viewer" | "member" | "admin" | "owner";

export const ROLE_LEVELS: Record<WorkspaceRole, number> = {
  viewer: 0,
  member: 1,
  admin: 2,
  owner: 3,
} as const;

// ─── Permission Definitions ────────────────────────────────────────────────

/**
 * Permission value can be:
 * - `true`  — unrestricted access
 * - `false` — no access
 * - `"own"` — access limited to resources the user created or is assigned to
 */
type PermissionValue = boolean | "own";

interface ResourcePermissions {
  read: PermissionValue;
  create: PermissionValue;
  edit: PermissionValue;
  delete: PermissionValue;
  manage: PermissionValue;
}

interface RolePermissions {
  issues: ResourcePermissions;
  projects: ResourcePermissions;
  members: ResourcePermissions;
  workflows: ResourcePermissions;
  workspace: ResourcePermissions;
}

/**
 * Complete permission matrix.
 *
 * viewer:  Read-only across the board.
 * member:  Can create issues/projects, edit own issues only.
 * admin:   Full CRUD on issues/projects, can manage members/workflows/workspace.
 * owner:   Unrestricted access to everything including workspace deletion.
 */
export const PERMISSIONS: Record<WorkspaceRole, RolePermissions> = {
  viewer: {
    issues: { read: true, create: false, edit: false, delete: false, manage: false },
    projects: { read: true, create: false, edit: false, delete: false, manage: false },
    members: { read: true, create: false, edit: false, delete: false, manage: false },
    workflows: { read: true, create: false, edit: false, delete: false, manage: false },
    workspace: { read: true, create: false, edit: false, delete: false, manage: false },
  },
  member: {
    issues: { read: true, create: true, edit: "own", delete: false, manage: false },
    projects: { read: true, create: true, edit: false, delete: false, manage: false },
    members: { read: true, create: false, edit: false, delete: false, manage: false },
    workflows: { read: true, create: false, edit: false, delete: false, manage: false },
    workspace: { read: true, create: false, edit: false, delete: false, manage: false },
  },
  admin: {
    issues: { read: true, create: true, edit: true, delete: true, manage: true },
    projects: { read: true, create: true, edit: true, delete: true, manage: true },
    members: { read: true, create: false, edit: false, delete: false, manage: true },
    workflows: { read: true, create: false, edit: false, delete: false, manage: true },
    workspace: { read: true, create: false, edit: false, delete: false, manage: true },
  },
  owner: {
    issues: { read: true, create: true, edit: true, delete: true, manage: true },
    projects: { read: true, create: true, edit: true, delete: true, manage: true },
    members: { read: true, create: true, edit: true, delete: true, manage: true },
    workflows: { read: true, create: true, edit: true, delete: true, manage: true },
    workspace: { read: true, create: true, edit: true, delete: true, manage: true },
  },
} as const;

// ─── Permission Helpers ────────────────────────────────────────────────────

/** The people an issue's edit rule names: its four Roles plus the legacy assignee. */
type EditableIssue = {
  creatorId: string;
  assigneeId?: string | null;
  productLeadId?: string | null;
  designerId?: string | null;
  developerId?: string | null;
  qaId?: string | null;
};

/** Who is editing: the id the Roles name, and the platform role that makes them staff. */
type Editor = { _id: string; platformRole?: Doc<"users">["platformRole"] };

/**
 * Checks whether a user with the given role can edit a specific issue.
 *
 * - admin / owner: `edit === true` -> always allowed
 * - member: `edit === "own"` -> allowed if the user is staff
 *   (staff edit everything, whatever their membership row says), created
 *   the issue, or holds one of its Roles (or the legacy assignee field)
 * - viewer: `edit === false` -> never allowed, staff included, as every edit
 *   needs the member role
 */
export function canEditIssue(
  role: WorkspaceRole,
  editor: Editor,
  issue: EditableIssue,
): boolean {
  const editPermission = PERMISSIONS[role].issues.edit;

  if (editPermission === true) {
    return true;
  }

  // A superadmin is always "owner" (withWorkspaceAccess), so only staff need checking here.
  if (editPermission === "own") {
    return isStaff(editor.platformRole) || [
      issue.creatorId, issue.productLeadId, issue.designerId, issue.developerId, issue.qaId,
      issue.assigneeId, // backward compat
    ].includes(editor._id);
  }

  return false;
}

/** Admins and owners delete any issue, a member only one they created. */
export function canDeleteIssue(role: WorkspaceRole, userId: string, issue: { creatorId: string }): boolean {
  return ROLE_LEVELS[role] >= ROLE_LEVELS.admin || (role === "member" && issue.creatorId === userId);
}

/**
 * Throws unless `canEditIssue` allows the edit. The one edit rule for
 * `issues.update`, `issues.bulkUpdate`, `issues.bulkMoveToTeam` and `checklists.toggleItem`,
 * so web and phone refuse the same edits.
 */
export function assertCanEditIssue(
  role: WorkspaceRole,
  editor: Editor,
  issue: EditableIssue,
): void {
  if (!canEditIssue(role, editor, issue)) {
    throw new ConvexError("You can only edit issues you created or are assigned to");
  }
}
