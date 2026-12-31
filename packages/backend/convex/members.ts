/**
 * Workspace member management.
 *
 * Handles listing members with user details, inviting new members,
 * updating roles, and removing members from a workspace.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { withWorkspaceAccess, getAuthenticatedUser, resolveAvatarUrl } from "./lib/auth";
import { sendEmail } from "./lib/email";
import { addedToWorkspaceEmail, invitationEmail } from "./lib/emailHtml";
import { isStaff } from "./lib/platformRoles";
import { hiddenDashboardWorkspaceIds } from "./lib/visibility";

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List all members of a workspace with user details (name, email, avatar).
 * Requires viewer+ access.
 */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "viewer",
    });

    const memberships = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    const members = await Promise.all(
      memberships.map(async (membership) => {
        const user = await ctx.db.get(membership.userId);
        return {
          _id: membership._id,
          _creationTime: membership._creationTime,
          workspaceId: membership.workspaceId,
          userId: membership.userId,
          role: membership.role,
          user: user
            ? {
                _id: user._id,
                name: user.name,
                email: user.email,
                avatarUrl: await resolveAvatarUrl(ctx, user),
                discordUserId: user.discordUserId,
              }
            : null,
        };
      }),
    );

    return members;
  },
});

/**
 * List all unique users who have workspace memberships across ALL workspaces.
 * Restricted to staff / superadmin. Used for the unified dashboard
 * assignee filter dropdown.
 */
export const listAllMembers = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthenticatedUser(ctx);

    if (!isStaff(user.platformRole)) {
      throw new ConvexError("Access denied: requires staff role");
    }

    // People who belong only to private workspaces stay off the dashboard too.
    const hiddenWorkspaceIds = await hiddenDashboardWorkspaceIds(ctx, user);
    const allMemberships = (await ctx.db.query("workspaceMembers").collect()).filter(
      (m) => !hiddenWorkspaceIds.has(m.workspaceId),
    );

    // Deduplicate by userId
    const uniqueUserIds = [...new Set(allMemberships.map((m) => m.userId))];

    const members = await Promise.all(
      uniqueUserIds.map(async (userId) => {
        const u = await ctx.db.get(userId);
        if (!u) return null;
        const avatarUrl = await resolveAvatarUrl(ctx, u);
        return {
          _id: u._id,
          name: u.name,
          email: u.email,
          avatarUrl,
        };
      }),
    );

    return members.filter(Boolean);
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Invite a user to a workspace by email.
 * Requires admin+ role.
 *
 * If the user already exists in the system, they are added directly.
 * If not, an invitation link is created and an invite email is sent.
 */
export const invite = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    email: v.string(),
    role: v.union(v.literal("member"), v.literal("admin"), v.literal("viewer")),
  },
  handler: async (ctx, args) => {
    const { user: inviter } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }

    // Look up user by email
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .unique();

    if (user) {
      // User exists — add them directly
      const existing = await ctx.db
        .query("workspaceMembers")
        .withIndex("by_workspace_user", (q) =>
          q.eq("workspaceId", args.workspaceId).eq("userId", user._id),
        )
        .unique();

      if (existing) {
        throw new ConvexError("User is already a member of this workspace");
      }

      const memberId = await ctx.db.insert("workspaceMembers", {
        workspaceId: args.workspaceId,
        userId: user._id,
        role: args.role,
      });

      await sendEmail(
        ctx,
        args.email,
        addedToWorkspaceEmail({ workspaceName: workspace.name, workspaceSlug: workspace.slug, role: args.role, inviterName: inviter.name ?? inviter.email }),
      );

      return memberId;
    }

    // User does not exist — create an invitation and send email
    const token = Array.from({ length: 32 }, () =>
      Math.floor(Math.random() * 16).toString(16),
    ).join("");

    const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;

    await ctx.db.insert("invitations", {
      workspaceId: args.workspaceId,
      email: args.email,
      role: args.role,
      token,
      expiresAt,
      createdBy: inviter._id,
      status: "pending",
    });

    await sendEmail(ctx, args.email, invitationEmail({ workspaceName: workspace.name, role: args.role, token, inviterName: inviter.name ?? inviter.email }));

    return null;
  },
});

/**
 * Update a member's role within a workspace.
 * Requires admin+ role. Cannot change the workspace owner's role.
 * Cannot set role to "owner" (no ownership transfer in MVP).
 */
export const updateRole = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    memberId: v.id("workspaceMembers"),
    role: v.union(v.literal("member"), v.literal("admin"), v.literal("viewer")),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const membership = await ctx.db.get(args.memberId);
    if (!membership) {
      throw new ConvexError("Member not found");
    }

    if (membership.workspaceId !== args.workspaceId) {
      throw new ConvexError("Member does not belong to this workspace");
    }

    // Cannot change the owner's role
    if (membership.role === "owner") {
      throw new ConvexError("Cannot change the workspace owner's role");
    }

    await ctx.db.patch(args.memberId, { role: args.role });

    return args.memberId;
  },
});

/**
 * Remove a member from a workspace, with the API keys they made for it.
 * Requires admin+ role. Cannot remove the workspace owner.
 */
export const remove = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    memberId: v.id("workspaceMembers"),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const membership = await ctx.db.get(args.memberId);
    if (!membership) {
      throw new ConvexError("Member not found");
    }

    if (membership.workspaceId !== args.workspaceId) {
      throw new ConvexError("Member does not belong to this workspace");
    }

    // Cannot remove the owner
    if (membership.role === "owner") {
      throw new ConvexError("Cannot remove the workspace owner");
    }

    // Their account-level keys check their own access on every call; these would keep working.
    const keys = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();
    for (const key of keys) if (key.createdById === membership.userId) await ctx.db.delete(key._id);

    await ctx.db.delete(args.memberId);

    return null;
  },
});
