/**
 * Workspace isolation middleware.
 *
 * Every workspace-scoped Convex query and mutation should call
 * `withWorkspaceAccess` to enforce tenant isolation and role-based access.
 */

import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { ROLE_LEVELS, type WorkspaceRole } from "./permissions";
import { isStaff } from "./platformRoles";

// ─── Types ─────────────────────────────────────────────────────────────────

/** Shared context type accepted by both queries and mutations. */
export type AuthCtx = QueryCtx | MutationCtx;

interface WorkspaceAccessOptions {
  /**
   * Minimum role required for this operation.
   * The user's effective role must be >= this level in the role hierarchy.
   */
  requireRole?: WorkspaceRole;
}

interface WorkspaceAccessResult {
  user: Doc<"users">;
  role: WorkspaceRole;
  workspaceId: Id<"workspaces">;
}

// ─── User Resolution ───────────────────────────────────────────────────────

/**
 * Ensures a user record exists in the `users` table for the currently
 * authenticated identity. Creates one with `platformRole: "client"` if missing.
 *
 * This is idempotent -- safe to call on every request.
 */
export async function ensureUserExists(
  ctx: MutationCtx,
): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError("Not authenticated");
  }

  const email = identity.email;
  if (!email) {
    throw new ConvexError("Not authenticated: identity has no email");
  }

  // Check for existing record
  const existing = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", email))
    .unique();

  if (existing) {
    return existing;
  }

  // Create a new user record with default client role
  const userId = await ctx.db.insert("users", {
    name: identity.name || email.split("@")[0],
    email,
    avatarUrl: identity.pictureUrl ?? undefined,
    platformRole: "client",
  });

  const user = await ctx.db.get(userId);
  if (!user) {
    throw new ConvexError("Failed to create user record");
  }

  return user;
}

/**
 * The signed-in user's row, looked up in the `users` table by email. Null when
 * signed out, when the identity has no email, or when no row matches it.
 */
export async function getAuthenticatedUserOrNull(
  ctx: AuthCtx,
): Promise<Doc<"users"> | null> {
  const email = (await ctx.auth.getUserIdentity())?.email;
  if (!email) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", email))
    .unique();
}

/**
 * Gets the authenticated user from the Convex auth context.
 *
 * Looks up the user in the `users` table by email. Throws if not
 * authenticated or if no matching user record exists.
 */
export async function getAuthenticatedUser(
  ctx: AuthCtx,
): Promise<Doc<"users">> {
  const user = await getAuthenticatedUserOrNull(ctx);
  if (user) return user;

  // Name the step that failed: the identity, its email, or the users row.
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError("Not authenticated");
  }
  if (!identity.email) {
    throw new ConvexError("Not authenticated: identity has no email");
  }
  throw new ConvexError("User not found");
}

/** Guard for superadmin-only operations. Returns the user. */
export async function requireSuperadmin(ctx: AuthCtx): Promise<Doc<"users">> {
  const user = await getAuthenticatedUser(ctx);
  if (user.platformRole !== "superadmin") {
    throw new ConvexError("Access denied: superadmin role required");
  }
  return user;
}

// ─── Avatar Resolution ────────────────────────────────────────────────────

/**
 * Resolves the display avatar URL for a user.
 * Uploaded avatar (Convex storage) takes precedence over auth-provider URL.
 */
export async function resolveAvatarUrl(
  ctx: AuthCtx,
  user: Doc<"users">,
): Promise<string | undefined> {
  if (user.avatarStorageId) {
    const storageUrl = await ctx.storage.getUrl(user.avatarStorageId);
    if (storageUrl) return storageUrl;
  }
  return user.avatarUrl;
}

/** The people with these ids, each as the web draws them: id, name and picture. */
export async function peopleById(ctx: AuthCtx, userIds: Id<"users">[]) {
  const users = await Promise.all([...new Set(userIds)].map((id) => ctx.db.get(id)));
  const people = users.flatMap((user) => (user ? [user] : [])).map(async (user) => {
    const avatarUrl = await resolveAvatarUrl(ctx, user);
    return [user._id, { _id: user._id, name: user.name, avatarUrl }] as const;
  });
  return new Map(await Promise.all(people));
}

// ─── Workspace Lookup ──────────────────────────────────────────────────────

/**
 * Looks up a workspace by its unique slug.
 * Throws "Workspace not found" if no workspace with that slug exists.
 */
export async function getWorkspaceBySlug(
  ctx: AuthCtx,
  slug: string,
): Promise<Doc<"workspaces">> {
  const workspace = await ctx.db
    .query("workspaces")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();

  if (!workspace) {
    throw new ConvexError("Workspace not found");
  }

  return workspace;
}

// ─── Workspace Access Control ──────────────────────────────────────────────

/**
 * Whether a given user (not the caller) can see a workspace, by the same rules
 * as withWorkspaceAccess: superadmins and staff see every workspace,
 * everyone else needs a membership row.
 */
export async function canAccessWorkspace(
  ctx: AuthCtx,
  userId: Id<"users">,
  workspaceId: Id<"workspaces">,
): Promise<boolean> {
  const user = await ctx.db.get(userId);
  if (!user) return false;
  if (isStaff(user.platformRole)) return true;
  const membership = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace_user", (q) => q.eq("workspaceId", workspaceId).eq("userId", userId))
    .unique();
  return membership !== null;
}

/**
 * Core workspace isolation function.
 *
 * Verifies that the current user has access to the given workspace and
 * optionally checks a minimum role requirement.
 *
 * Access rules by platform role:
 *
 * - `superadmin` -- Always granted full access (effective role: "owner").
 *
 * - `staff` -- Implicit access to ALL workspaces (effective role:
 *   "admin"). If the user also has an explicit membership in the workspace,
 *   the explicit role takes precedence.
 *
 * - `client` -- MUST have an explicit membership row in `workspaceMembers`.
 *   No membership = "Access denied".
 */
export async function withWorkspaceAccess(
  ctx: AuthCtx,
  workspaceId: Id<"workspaces">,
  options?: WorkspaceAccessOptions,
): Promise<WorkspaceAccessResult> {
  const user = await getAuthenticatedUser(ctx);
  const role = await workspaceRoleFor(ctx, user, workspaceId);
  if (!role) {
    throw new ConvexError("Access denied");
  }

  if (options?.requireRole && ROLE_LEVELS[role] < ROLE_LEVELS[options.requireRole]) {
    throw new ConvexError(
      `Insufficient permissions: requires "${options.requireRole}" role`,
    );
  }

  return { user, role, workspaceId };
}

/**
 * The role `withWorkspaceAccess` gives `user` in a workspace, or null when it refuses them:
 * superadmin is the owner, staff take their membership's role or else admin, and clients
 * need a membership.
 */
export async function workspaceRoleFor(
  ctx: AuthCtx,
  user: Doc<"users">,
  workspaceId: Id<"workspaces">,
): Promise<WorkspaceRole | null> {
  if (user.platformRole === "superadmin") return "owner";
  const membership = await ctx.db
    .query("workspaceMembers")
    .withIndex("by_workspace_user", (q) =>
      q.eq("workspaceId", workspaceId).eq("userId", user._id),
    )
    .unique();
  if (isStaff(user.platformRole)) return membership?.role ?? "admin";
  return membership?.role ?? null;
}
