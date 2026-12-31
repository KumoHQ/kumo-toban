/**
 * Workspace CRUD operations.
 *
 * Handles workspace creation with auto-setup (default team, workflow states,
 * membership), workspace listing, retrieval, update, and deletion.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  pickWorkspacePrefix,
  derivePrefix,
  deriveTeamIdentifier,
  prefixUnavailableReason,
} from "./lib/identifier";
import {
  getAuthenticatedUser,
  getAuthenticatedUserOrNull,
  withWorkspaceAccess,
  ensureUserExists,
  getWorkspaceBySlug,
  requireSuperadmin,
} from "./lib/auth";
import { ROLES, roleValidator } from "./lib/roles";
import {
  getTemplateById,
  workflowFor,
  type WorkflowStateTemplate,
  type WorkspaceTemplate,
} from "./lib/workspaceTemplates";
import { listedWorkspaces, phoneWorkspaces } from "./lib/visibility";

// ─── Helpers ──────────────────────────────────────────────────────────────

const SLUG_REGEX = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

/** The web app's own top-level addresses (apps/web/src/app). A workspace at one of them could never be opened. */
const RESERVED_SLUGS = new Set(["admin", "ai", "api", "auth", "billing", "dashboard", "invite", "onboarding", "reviews", "ui-preview", "upload"]);

function validateSlug(slug: string): void {
  if (slug.length < 2 || slug.length > 50) {
    throw new ConvexError("A web address has 2 to 50 characters");
  }
  if (!SLUG_REGEX.test(slug)) {
    throw new ConvexError("A web address has only lowercase letters, digits and hyphens, and starts and ends with a letter or digit");
  }
  if (RESERVED_SLUGS.has(slug)) {
    throw new ConvexError(`"${slug}" is used by the app itself. Choose another web address`);
  }
}

/** Creates a Team with its states, and puts its creator on it. */
export async function insertTeam(
  ctx: MutationCtx,
  team: { workspaceId: Id<"workspaces">; name: string; identifier: string; isPrivate?: boolean },
  creatorId: Id<"users">,
  states: WorkflowStateTemplate[],
): Promise<Id<"teams">> {
  const teamId = await ctx.db.insert("teams", { isPrivate: false, ...team, issueCounter: 0 });
  await ctx.db.insert("teamMembers", { teamId, userId: creatorId });
  await Promise.all(states.map((state) => ctx.db.insert("workflowStates", { ...state, teamId, workspaceId: team.workspaceId })));
  return teamId;
}

/**
 * Apply a workspace template: creates teams and their workflow states.
 * Skips teams whose identifier already exists in the workspace.
 */
export async function applyWorkspaceTemplate(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  userId: Id<"users">,
  template: WorkspaceTemplate,
): Promise<Id<"teams">[]> {
  const createdTeamIds: Id<"teams">[] = [];

  for (const teamTemplate of template.teams) {
    // Skip if a team with this identifier already exists
    const existing = await ctx.db
      .query("teams")
      .withIndex("by_workspace_identifier", (q: any) =>
        q.eq("workspaceId", workspaceId).eq("identifier", teamTemplate.identifier),
      )
      .unique();

    if (existing) continue;

    const { name, identifier, workflowStates } = teamTemplate;
    const teamId = await insertTeam(ctx, { workspaceId, name, identifier }, userId, workflowStates);
    createdTeamIds.push(teamId);
  }

  return createdTeamIds;
}

/** Resolves each workspace's logo URL from storage. */
async function withLogoUrls(ctx: QueryCtx, workspaces: Doc<"workspaces">[]) {
  return await Promise.all(
    workspaces.map(async (ws) => ({
      ...ws,
      logoUrl: ws.logoStorageId ? ((await ctx.storage.getUrl(ws.logoStorageId)) ?? undefined) : undefined,
    })),
  );
}

// ─── Queries ──────────────────────────────────────────────────────────────

/**
 * List workspaces the current user belongs to.
 *
 * - superadmin / staff: returns all workspaces.
 * - client: returns only workspaces with explicit membership.
 */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthenticatedUserOrNull(ctx);
    return user ? await withLogoUrls(ctx, await listedWorkspaces(ctx, user)) : [];
  },
});

/**
 * The workspaces the current user can open on the phone, for its switcher and
 * launch. Empty when signed out.
 */
export const listForPhone = query({
  args: {},
  handler: async (ctx) => {
    const user = await getAuthenticatedUserOrNull(ctx);
    return user ? await withLogoUrls(ctx, await phoneWorkspaces(ctx, user)) : [];
  },
});

/**
 * Mute or unmute a workspace for the current user: silences its pushes on all
 * their phones, while its Inbox still fills.
 */
export const setMuted = mutation({
  args: { workspaceId: v.id("workspaces"), muted: v.boolean() },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId);
    const others = (user.mutedWorkspaceIds ?? []).filter((id) => id !== args.workspaceId);
    await ctx.db.patch(user._id, {
      mutedWorkspaceIds: args.muted ? [...others, args.workspaceId] : others,
    });
  },
});

/** The workspaces the current user has muted; none when signed out. */
export const listMuted = query({
  args: {},
  handler: async (ctx) => {
    if (!(await ctx.auth.getUserIdentity())) return [];
    const user = await getAuthenticatedUser(ctx);
    return user.mutedWorkspaceIds ?? [];
  },
});

/**
 * Get a workspace by its slug with access check.
 * Returns the workspace data plus the user's effective role,
 * or null if not authenticated / no access.
 */
export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    // Look up workspace by slug (return null instead of throwing)
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();

    if (!workspace) {
      return null;
    }

    // Check access gracefully — return null if not authenticated or no access
    try {
      const { role } = await withWorkspaceAccess(ctx, workspace._id);

      // Resolve logo URL from storage
      let logoUrl: string | undefined;
      if (workspace.logoStorageId) {
        logoUrl = (await ctx.storage.getUrl(workspace.logoStorageId)) ?? undefined;
      }

      return { ...workspace, logoUrl, role };
    } catch {
      return null;
    }
  },
});

/**
 * Get a workspace by its ID with access check.
 * Returns the workspace data plus the user's effective role.
 */
export const getById = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    const { role } = await withWorkspaceAccess(ctx, args.workspaceId);

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }

    // Resolve logo URL from storage
    let logoUrl: string | undefined;
    if (workspace.logoStorageId) {
      logoUrl = (await ctx.storage.getUrl(workspace.logoStorageId)) ?? undefined;
    }

    return { ...workspace, logoUrl, role };
  },
});

// ─── Mutations ────────────────────────────────────────────────────────────

/**
 * Check whether a workspace prefix is free, and suggest one from the name.
 *
 * Used live by the creation form. `create` re-checks server-side — this is for
 * feedback before submit, not authorization.
 */
export const checkPrefix = query({
  args: { prefix: v.optional(v.string()), name: v.optional(v.string()) },
  handler: async (ctx, args) => {
    // The first person on a new server has no user row until they create the workspace.
    if (!(await ctx.auth.getUserIdentity())) throw new ConvexError("Not authenticated");

    const suggestion = args.name ? derivePrefix(args.name) : null;
    const candidate = (args.prefix ?? suggestion ?? "").trim().toUpperCase();
    if (!candidate) {
      return { prefix: "", suggestion, available: false, reason: null };
    }

    const reason = await prefixUnavailableReason(ctx, candidate);
    return { prefix: candidate, suggestion, available: reason === null, reason };
  },
});

/** Clients join workspaces, they don't make them. The exception is a new server, where someone has to go first. */
async function mayCreateWorkspace(ctx: QueryCtx, user: Doc<"users"> | null): Promise<boolean> {
  if (user && user.platformRole !== "client") return true;
  return (await ctx.db.query("workspaces").first()) === null;
}

/** Whether the signed-in user can create a workspace. */
export const canCreate = query({
  args: {},
  handler: async (ctx) => {
    if (!(await ctx.auth.getUserIdentity())) return false;
    return await mayCreateWorkspace(ctx, await getAuthenticatedUserOrNull(ctx));
  },
});

/**
 * Create a workspace, its owner's membership, and its first Team with a state
 * for each Role in `roles`. With `templateId` it gets that template's Teams
 * instead.
 */
export const create = mutation({
  args: {
    name: v.string(),
    slug: v.string(),
    templateId: v.optional(v.string()),
    teamName: v.optional(v.string()),
    roles: v.optional(v.array(roleValidator)),
    // Opens every issue identifier in this workspace and cannot be changed
    // once an issue exists. Derived from the name when omitted.
    prefix: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await ensureUserExists(ctx);

    if (!(await mayCreateWorkspace(ctx, user))) {
      throw new ConvexError("Client users cannot create workspaces");
    }

    // Validate slug format
    validateSlug(args.slug);

    // Check slug uniqueness
    const existing = await ctx.db
      .query("workspaces")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();

    if (existing) {
      throw new ConvexError(`Another workspace already has the web address "${args.slug}"`);
    }

    // Validate template if provided
    const template = args.templateId
      ? getTemplateById(args.templateId)
      : undefined;
    if (args.templateId && !template) {
      throw new ConvexError("Invalid template ID");
    }

    // Without a prefix no issue can be created here, so it is assigned up
    // front rather than lazily.
    const prefix = await pickWorkspacePrefix(ctx, args.name, args.prefix);

    const workspaceId = await ctx.db.insert("workspaces", {
      name: args.name,
      slug: args.slug,
      ownerId: user._id,
      prefix,
      issueCounter: 0,
    });

    await ctx.db.insert("workspaceMembers", {
      workspaceId,
      userId: user._id,
      role: "owner",
    });

    if (template) {
      await applyWorkspaceTemplate(ctx, workspaceId, user._id, template);
      return { workspaceId, teamId: null };
    }

    const name = args.teamName?.trim() || "General";
    const teamId = await insertTeam(ctx, { workspaceId, name, identifier: deriveTeamIdentifier(name) }, user._id, workflowFor(args.roles ?? ROLES));
    return { workspaceId, teamId };
  },
});

/**
 * Update workspace settings. Requires admin+ role.
 */
export const update = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    name: v.optional(v.string()),
    slug: v.optional(v.string()),
    logo: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const updates: Record<string, string> = {};

    if (args.name !== undefined) {
      updates.name = args.name;
    }

    if (args.slug !== undefined) {
      validateSlug(args.slug);

      // Check uniqueness (excluding current workspace)
      const existing = await ctx.db
        .query("workspaces")
        .withIndex("by_slug", (q) => q.eq("slug", args.slug!))
        .unique();

      if (existing && existing._id !== args.workspaceId) {
        throw new ConvexError(`Another workspace already has the web address "${args.slug}"`);
      }

      updates.slug = args.slug;
    }

    if (args.logo !== undefined) {
      updates.logo = args.logo;
    }

    if (Object.keys(updates).length > 0) {
      await ctx.db.patch(args.workspaceId, updates);
    }

    return args.workspaceId;
  },
});

/**
 * Archive a workspace (soft-hide). Requires admin+ (owner or admin) role.
 * Archived workspaces are hidden from the consolidated dashboard and
 * workspace list.
 */
export const archive = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }

    await ctx.db.patch(args.workspaceId, {
      isArchived: true,
    });

    return null;
  },
});

/**
 * Mark a workspace private: keep it off the cross-workspace dashboard for
 * staff who aren't its members. Superadmin only.
 */
export const setHiddenFromDashboard = mutation({
  args: { workspaceId: v.id("workspaces"), hidden: v.boolean() },
  handler: async (ctx, args) => {
    await requireSuperadmin(ctx);
    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }
    await ctx.db.patch(args.workspaceId, { hiddenFromDashboard: args.hidden });
    return null;
  },
});

/**
 * Unarchive a workspace. Requires admin+ (owner or admin) role.
 */
export const unarchive = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }

    await ctx.db.patch(args.workspaceId, {
      isArchived: false,
    });

    return null;
  },
});

/**
 * Generate a signed upload URL for workspace logo upload.
 * Requires admin+ role.
 */
export const generateLogoUploadUrl = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Save the uploaded logo's storage ID to the workspace record.
 * Deletes the previous logo from storage if one existed.
 * Requires admin+ role.
 */
export const saveLogo = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }

    // Delete old logo from storage if exists
    if (workspace.logoStorageId) {
      await ctx.storage.delete(workspace.logoStorageId);
    }

    await ctx.db.patch(args.workspaceId, {
      logoStorageId: args.storageId,
    });

    return args.workspaceId;
  },
});

/**
 * Remove the workspace logo.
 * Requires admin+ role.
 */
export const removeLogo = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const workspace = await ctx.db.get(args.workspaceId);
    if (!workspace) {
      throw new ConvexError("Workspace not found");
    }

    if (workspace.logoStorageId) {
      await ctx.storage.delete(workspace.logoStorageId);
      await ctx.db.patch(args.workspaceId, {
        logoStorageId: undefined,
      });
    }

    return args.workspaceId;
  },
});

/**
 * Apply a workspace template to an existing workspace.
 * Creates teams defined in the template, skipping any whose identifier
 * already exists. Requires admin+ role.
 */
export const applyTemplate = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    templateId: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "admin",
    });

    const template = getTemplateById(args.templateId);
    if (!template) {
      throw new ConvexError("Invalid template ID");
    }

    const createdTeamIds = await applyWorkspaceTemplate(
      ctx,
      args.workspaceId,
      user._id,
      template,
    );

    return { createdTeamIds, templateName: template.name };
  },
});

/**
 * Delete a workspace and all associated memberships.
 * Requires owner role. Hard delete for MVP.
 */
export const remove = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, {
      requireRole: "owner",
    });

    // Delete all workspace members
    const members = await ctx.db
      .query("workspaceMembers")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    await Promise.all(members.map((m) => ctx.db.delete(m._id)));

    // Delete all teams and their members/workflow states
    const teams = await ctx.db
      .query("teams")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .collect();

    await Promise.all(
      teams.map(async (team) => {
        // Delete team members
        const teamMembers = await ctx.db
          .query("teamMembers")
          .withIndex("by_team", (q) => q.eq("teamId", team._id))
          .collect();
        await Promise.all(teamMembers.map((tm) => ctx.db.delete(tm._id)));

        // Delete workflow states
        const states = await ctx.db
          .query("workflowStates")
          .withIndex("by_team", (q) => q.eq("teamId", team._id))
          .collect();
        await Promise.all(states.map((s) => ctx.db.delete(s._id)));

        // Delete the team
        await ctx.db.delete(team._id);
      }),
    );

    // Delete the workspace
    await ctx.db.delete(args.workspaceId);

    return null;
  },
});

// ─── Internal Queries ────────────────────────────────────────────────────────
