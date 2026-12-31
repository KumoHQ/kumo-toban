/**
 * Workspace invitation management via invite links.
 *
 * Handles creating shareable invite links with configurable roles,
 * accepting invitations (with optional team/project auto-assignment),
 * listing active invitations, and revoking pending invites.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { withWorkspaceAccess, getAuthenticatedUserOrNull, ensureUserExists } from "./lib/auth";
import { ROLE_LEVELS } from "./lib/permissions";
import { sendEmail } from "./lib/email";
import { invitationEmail } from "./lib/emailHtml";

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Generate a workspace invite link.
 *
 * Creates a pending invitation with a unique token that can be shared.
 * The token expires after 7 days. Optionally pre-assigns teams and projects
 * that the invitee will be added to upon acceptance.
 *
 * Requires admin+ role on the workspace.
 */
export const create = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    role: v.union(v.literal("admin"), v.literal("member"), v.literal("viewer")),
    email: v.optional(v.string()),
    teamIds: v.optional(v.array(v.id("teams"))),
    projectIds: v.optional(v.array(v.id("projects"))),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    // Generate a 32-character hex token
    const token = Array.from({ length: 32 }, () =>
      Math.floor(Math.random() * 16).toString(16),
    ).join("");

    // Expires in 7 days
    const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;

    await ctx.db.insert("invitations", {
      workspaceId: args.workspaceId,
      email: args.email,
      role: args.role,
      token,
      expiresAt,
      createdBy: user._id,
      status: "pending",
      teamIds: args.teamIds,
      projectIds: args.projectIds,
    });

    // Send invite email if an email address was provided
    if (args.email) {
      const workspace = await ctx.db.get(args.workspaceId);
      if (workspace) {
        await sendEmail(ctx, args.email, invitationEmail({ workspaceName: workspace.name, role: args.role, token, inviterName: user.name ?? user.email }));
      }
    }

    return { token, inviteUrl: token };
  },
});

/**
 * Accept a workspace invitation.
 *
 * Validates the invitation token, checks expiry and status, then creates
 * the workspace membership. If the invitation specifies teams or projects,
 * the user is automatically added to those as well.
 *
 * The caller must be authenticated but does NOT need existing workspace access.
 */
export const accept = mutation({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    // Use ensureUserExists so new sign-ups get a users record created
    const user = await ensureUserExists(ctx);

    // Look up invitation by token
    const invitation = await ctx.db
      .query("invitations")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();

    if (!invitation) {
      throw new ConvexError("Invalid invitation link");
    }

    // Validate status
    if (invitation.status !== "pending") {
      throw new ConvexError(
        `This invitation has already been ${invitation.status}`,
      );
    }

    // Validate expiry
    if (invitation.expiresAt <= Date.now()) {
      // Mark as expired for future lookups
      await ctx.db.patch(invitation._id, { status: "expired" });
      throw new ConvexError("This invitation has expired");
    }

    // Check if user is already a workspace member
    const existingMembership = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace_user", (q) =>
        q
          .eq("workspaceId", invitation.workspaceId)
          .eq("userId", user._id),
      )
      .unique();

    if (existingMembership) {
      throw new ConvexError("You are already a member of this workspace");
    }

    // Create workspace membership
    await ctx.db.insert("workspaceMembers", {
      workspaceId: invitation.workspaceId,
      userId: user._id,
      role: invitation.role,
    });

    // Add to teams if specified
    if (invitation.teamIds && invitation.teamIds.length > 0) {
      for (const teamId of invitation.teamIds) {
        await ctx.db.insert("teamMembers", {
          teamId,
          userId: user._id,
        });
      }
    }

    // Add to projects if specified
    if (invitation.projectIds && invitation.projectIds.length > 0) {
      for (const projectId of invitation.projectIds) {
        await ctx.db.insert("projectMembers", {
          projectId,
          userId: user._id,
        });
      }
    }

    // Mark invitation as accepted
    await ctx.db.patch(invitation._id, { status: "accepted" });

    return { workspaceId: invitation.workspaceId, slug: (await ctx.db.get(invitation.workspaceId))?.slug };
  },
});

/**
 * Revoke a pending invitation.
 *
 * Only pending invitations can be revoked. The invitation must belong
 * to the specified workspace. Requires admin+ role.
 */
export const revoke = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    invitationId: v.id("invitations"),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const invitation = await ctx.db.get(args.invitationId);
    if (!invitation) {
      throw new ConvexError("Invitation not found");
    }

    if (invitation.workspaceId !== args.workspaceId) {
      throw new ConvexError("Invitation does not belong to this workspace");
    }

    if (invitation.status !== "pending") {
      throw new ConvexError(
        `Cannot revoke an invitation that has been ${invitation.status}`,
      );
    }

    await ctx.db.patch(args.invitationId, { status: "revoked" });

    return null;
  },
});

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * Get invitation details by token for the invite landing page.
 *
 * This is a public query (no auth required) so unauthenticated users
 * can see the workspace name and role before signing in to accept.
 * `memberSlug` is set when the caller is in the workspace already.
 */
export const getByToken = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const invitation = await ctx.db
      .query("invitations")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();

    if (!invitation) {
      return null;
    }

    // Fetch workspace name for display
    const workspace = await ctx.db.get(invitation.workspaceId);
    const workspaceName = workspace?.name ?? "Unknown workspace";

    const user = await getAuthenticatedUserOrNull(ctx);
    const membership =
      user &&
      (await ctx.db
        .query("workspaceMembers")
        .withIndex("by_workspace_user", (q) => q.eq("workspaceId", invitation.workspaceId).eq("userId", user._id))
        .unique());

    return {
      _id: invitation._id,
      workspaceId: invitation.workspaceId,
      workspaceName,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      teamIds: invitation.teamIds,
      projectIds: invitation.projectIds,
      memberSlug: membership ? workspace?.slug : undefined,
    };
  },
});

/**
 * List all invitations for a workspace.
 *
 * Returns invitations sorted by creation time (newest first).
 * Uses the by_workspace index and includes all statuses so admins
 * can see recently accepted/revoked invitations alongside pending ones.
 *
 * Requires admin+ role.
 */
export const list = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const { role } = await withWorkspaceAccess(ctx, args.workspaceId);

    // Non-admin users get an empty list instead of an error
    if (role !== "admin" && role !== "owner") {
      return [];
    }

    const invitations = await ctx.db
      .query("invitations")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", args.workspaceId),
      )
      .order("desc")
      .collect();

    return invitations;
  },
});
