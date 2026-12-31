/**
 * User profile management.
 *
 * Handles profile updates including name and avatar upload via
 * Convex file storage.
 */

import { ConvexError, v } from "convex/values";
import { mutation, internalMutation } from "./_generated/server";
import { getAuthenticatedUser } from "./lib/auth";
import { platformRoleValidator } from "./lib/platformRoles";

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Generate a signed upload URL for avatar image upload.
 * The client POSTs the file directly to this URL.
 */
export const generateAvatarUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await getAuthenticatedUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Save the uploaded avatar's storage ID to the user record.
 * Deletes the previous avatar from storage if one existed.
 */
export const saveAvatar = mutation({
  args: {
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    // Delete old avatar from storage if exists
    if (user.avatarStorageId) {
      await ctx.storage.delete(user.avatarStorageId);
    }

    await ctx.db.patch(user._id, {
      avatarStorageId: args.storageId,
    });

    return user._id;
  },
});

/**
 * Remove the user's uploaded avatar.
 * Falls back to the auth-provider avatarUrl (if any).
 */
export const removeAvatar = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthenticatedUser(ctx);

    if (user.avatarStorageId) {
      await ctx.storage.delete(user.avatarStorageId);
      await ctx.db.patch(user._id, {
        avatarStorageId: undefined,
      });
    }

    return user._id;
  },
});

/**
 * Set a user's platformRole by email WITHOUT an auth check — for a superadmin to
 * run from the CLI:
 *   bunx convex run users:setPlatformRoleByEmailInternal '{"email":"x@y.co","platformRole":"staff"}'
 * (lib/platformRoles.ts says what each one is; use "client" to revoke).
 * Internal — not exposed to clients.
 *
 * Creates the users row if it doesn't exist yet. The app's users record is created
 * lazily (only on createWorkspace / accept-invite), so this lets you promote
 * someone right after sign-up, or by email before their first login. The email must
 * match the one they sign in with — getAuthenticatedUser matches the auth
 * identity's email against this row.
 */
export const setPlatformRoleByEmailInternal = internalMutation({
  args: {
    email: v.string(),
    platformRole: platformRoleValidator,
  },
  handler: async (ctx, args) => {
    const email = args.email.trim();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { platformRole: args.platformRole });
      return { userId: existing._id, platformRole: args.platformRole, created: false };
    }
    // No users row yet (signed up but never created/joined a workspace, or
    // pre-provisioning before first login). Create it — getAuthenticatedUser will
    // match it by email on the next authenticated request.
    const userId = await ctx.db.insert("users", {
      name: email.split("@")[0],
      email,
      platformRole: args.platformRole,
    });
    return { userId, platformRole: args.platformRole, created: true };
  },
});

/**
 * Update the user's display name.
 */
export const updateProfile = mutation({
  args: {
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    const trimmed = args.name.trim();
    if (trimmed.length < 1 || trimmed.length > 100) {
      throw new ConvexError("Name must be between 1 and 100 characters");
    }

    await ctx.db.patch(user._id, { name: trimmed });
    return user._id;
  },
});
