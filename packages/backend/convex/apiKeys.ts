/**
 * API key management.
 *
 * Provides CRUD operations for API keys including generation with SHA-256
 * hashing, scoped access control, and secure key lookup.
 *
 * Keys follow the format: km_ + 32 random bytes as base64url.
 * Only the hash is stored; the full key is returned once at creation time.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, internalQuery, internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { withWorkspaceAccess, getAuthenticatedUser } from "./lib/auth";
import { EXTENSION_SCOPES } from "./extensions/scopes";

// ─── Internal Queries (used by API authentication) ──────────────────────────

/**
 * Look up an API key by its SHA-256 hash.
 * Internal only -- used by the REST API authentication helper.
 */
export const getByHash = internalQuery({
  args: { keyHash: v.string() },
  handler: async (ctx, args) => {
    const apiKey = await ctx.db
      .query("apiKeys")
      .withIndex("by_key_hash", (q) => q.eq("keyHash", args.keyHash))
      .unique();

    return apiKey;
  },
});

/**
 * Update the lastUsedAt timestamp on an API key.
 * Internal only -- called by the REST API authentication helper.
 */
export const updateLastUsed = internalMutation({
  args: { apiKeyId: v.id("apiKeys") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.apiKeyId, {
      lastUsedAt: Date.now(),
    });
  },
});

// ─── Public Queries ─────────────────────────────────────────────────────────

/**
 * List API keys for a workspace.
 * Shows prefix, name, scopes, lastUsedAt -- NOT the full key.
 * Requires admin+ role.
 */
export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const apiKeys = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    // Join with creator user info
    const keysWithCreator = await Promise.all(
      apiKeys.map(async (key) => {
        const creator = await ctx.db.get(key.createdById);
        return {
          _id: key._id,
          _creationTime: key._creationTime,
          name: key.name,
          keyPrefix: key.keyPrefix,
          scopes: key.scopes,
          lastUsedAt: key.lastUsedAt,
          createdBy: creator
            ? {
                _id: creator._id,
                name: creator.name,
                email: creator.email,
              }
            : null,
        };
      }),
    );

    return keysWithCreator;
  },
});

// ─── Public Mutations ───────────────────────────────────────────────────────

/**
 * Create a new API key.
 *
 * Generates a random key with `km_` prefix, hashes it with SHA-256,
 * and stores the hash. Returns the full key ONCE -- it cannot be
 * retrieved again.
 *
 * Requires admin+ role.
 */
/**
 * List the caller's account-level API keys (no workspace binding — they work
 * across every workspace the owner belongs to). Shown alongside workspace
 * keys in settings; only the creator sees theirs.
 */
export const listAccountLevel = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthenticatedUser(ctx);

    const keys = await ctx.db
      .query("apiKeys")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", undefined))
      .collect();

    return keys
      .filter((k) => k.createdById === user._id)
      .map((k) => ({
        _id: k._id,
        _creationTime: k._creationTime,
        name: k.name,
        keyPrefix: k.keyPrefix,
        scopes: k.scopes,
        lastUsedAt: k.lastUsedAt,
      }));
  },
});

export const create = mutation({
  args: {
    workspaceId: v.optional(v.id("workspaces")),
    name: v.string(),
    scopes: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    let userId: Id<"users">;

    if (args.workspaceId) {
      // Workspace-scoped key: require admin access
      const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
        requireRole: "admin",
      });
      userId = user._id;
    } else {
      // Account-level key: just need authenticated user
      const user = await getAuthenticatedUser(ctx);
      userId = user._id;
    }

    if (!args.name.trim()) {
      throw new ConvexError("API key name is required");
    }

    if (args.scopes.length === 0) {
      throw new ConvexError("At least one scope is required");
    }

    // These reach past any one workspace: superadmins only, and never bound to one.
    const extension = Object.keys(EXTENSION_SCOPES).find((s) => args.scopes.includes(s));
    if (extension) {
      if (args.workspaceId) {
        throw new ConvexError(`A key with ${extension} must be account-level`);
      }
      const creator = await ctx.db.get(userId);
      if (creator?.platformRole !== "superadmin") {
        throw new ConvexError(`Only superadmins can create a key with ${extension}`);
      }
    }

    // Generate random key: km_ + 32 random bytes as base64url
    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);

    // Convert to base64url encoding
    const base64 = btoa(String.fromCharCode(...randomBytes));
    const base64url = base64
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=/g, "");

    const fullKey = `km_${base64url}`;
    const keyPrefix = fullKey.substring(0, 10);

    // Hash the key with SHA-256
    const encoder = new TextEncoder();
    const data = encoder.encode(fullKey);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const keyHash = hashArray
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    // Store the key record
    const apiKeyId = await ctx.db.insert("apiKeys", {
      workspaceId: args.workspaceId,
      name: args.name.trim(),
      keyHash,
      keyPrefix,
      scopes: args.scopes,
      createdById: userId,
    });

    // Return the full key ONCE
    return {
      apiKeyId,
      key: fullKey,
      keyPrefix,
      name: args.name.trim(),
      scopes: args.scopes,
    };
  },
});

/**
 * Promote an existing workspace-scoped key to account-level (clears the
 * workspace binding so the same key string works across all the owner's
 * workspaces). Internal only — run by an operator via `convex run`; matching
 * on prefix AND name guards against patching the wrong row.
 */
export const promoteToAccountLevelInternal = internalMutation({
  args: { keyPrefix: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    const matches = (await ctx.db.query("apiKeys").collect()).filter(
      (k) => k.keyPrefix === args.keyPrefix && k.name === args.name,
    );
    if (matches.length === 0) {
      throw new ConvexError(`No API key named "${args.name}" with prefix ${args.keyPrefix}`);
    }
    if (matches.length > 1) {
      throw new ConvexError(`Multiple keys match ${args.keyPrefix} / "${args.name}"`);
    }
    const key = matches[0]!;
    if (!key.workspaceId) {
      return { alreadyAccountLevel: true, name: key.name };
    }
    await ctx.db.patch(key._id, { workspaceId: undefined });
    return { promoted: true, name: key.name };
  },
});

/**
 * Revoke (delete) an API key.
 * Requires admin+ role.
 */
export const revoke = mutation({
  args: { apiKeyId: v.id("apiKeys") },
  handler: async (ctx, args) => {
    const apiKey = await ctx.db.get(args.apiKeyId);
    if (!apiKey) {
      throw new ConvexError("API key not found");
    }

    if (apiKey.workspaceId) {
      // Workspace-scoped key: require admin access to that workspace
      await withWorkspaceAccess(ctx, apiKey.workspaceId, {
        requireRole: "admin",
      });
    } else {
      // Account-level key: only the creator can revoke
      const user = await getAuthenticatedUser(ctx);
      if (user._id !== apiKey.createdById) {
        throw new ConvexError("Only the key creator can revoke account-level API keys");
      }
    }

    await ctx.db.delete(args.apiKeyId);

    return null;
  },
});
