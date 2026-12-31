/**
 * Slack connection, one per workspace (like githubTokens).
 *
 * The bot token (scopes `files:read`, `channels:history`, `groups:history`) lets
 * the MCP fetch Slack files shared in the workspace's Slack, so Claude can
 * attach them by their link or their message's link. Stored as is
 * because it's used for API calls; only the prefix reaches the frontend.
 */

import { ConvexError, v } from "convex/values";
import { query, mutation, action, internalQuery, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { withWorkspaceAccess } from "./lib/auth";

const SLACK_SCOPES = ["files:read", "channels:history", "groups:history"];

/** The token of the workspace an issue is in, or null. Internal: the MCP's Slack fetch. */
export const getTokenForIssueInternal = internalQuery({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) return null;
    const row = await ctx.db
      .query("slackTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", issue.workspaceId))
      .unique();
    return row?.token ?? null;
  },
});

/** Saves a token `saveToken` has checked with Slack, replacing any earlier one. */
export const saveTokenInternal = internalMutation({
  args: {
    workspaceId: v.id("workspaces"),
    token: v.string(),
    tokenPrefix: v.string(),
    teamId: v.string(),
    teamName: v.string(),
    addedBy: v.id("users"),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("slackTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    return await ctx.db.insert("slackTokens", { ...args, addedAt: Date.now() });
  },
});

/**
 * Checks a Slack bot token with Slack (auth.test) and saves it. Admin+.
 * Bot tokens only: a user token reaches that person's private messages, and
 * anyone with the workspace's MCP access could pull those files into an issue.
 */
export const saveToken = action({
  args: { workspaceId: v.id("workspaces"), token: v.string() },
  handler: async (ctx, args): Promise<{ teamName: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity?.email) throw new ConvexError("Not authenticated");
    const user = await ctx.runQuery(internal.githubTokens.getUserByEmail, { email: identity.email });
    if (!user) throw new ConvexError("User not found");
    await ctx.runQuery(internal.githubTokens.checkWorkspaceAdmin, { workspaceId: args.workspaceId, userId: user._id });

    const token = args.token.trim();
    if (!token.startsWith("xoxb-")) throw new ConvexError("Use the app's Bot User OAuth Token (it starts with xoxb-).");
    const res = await fetch("https://slack.com/api/auth.test", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    const body = (await res.json()) as { ok?: boolean; error?: string; team?: string; team_id?: string };
    if (!body.ok || !body.team_id) throw new ConvexError(`Slack didn't accept the token (${body.error ?? `HTTP ${res.status}`}).`);
    // files:read for file links; the history scopes to find the file in a message link.
    const scopes = (res.headers.get("x-oauth-scopes") ?? "").split(",").map((s) => s.trim());
    const missing = SLACK_SCOPES.filter((scope) => !scopes.includes(scope));
    if (missing.length) {
      throw new ConvexError(`The token lacks the ${missing.join(", ")} scope${missing.length > 1 ? "s" : ""}. Add ${missing.length > 1 ? "them" : "it"} under OAuth & Permissions, reinstall the app, and copy the token again.`);
    }
    const teamName = body.team ?? body.team_id;
    await ctx.runMutation(internal.slackTokens.saveTokenInternal, {
      workspaceId: args.workspaceId,
      token,
      tokenPrefix: token.slice(0, 10),
      teamId: body.team_id,
      teamName,
      addedBy: user._id,
    });
    return { teamName };
  },
});

/** The workspace's Slack connection (never the token), or null. Member+. */
export const get = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, { requireRole: "member" });
    const row = await ctx.db
      .query("slackTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    if (!row) return null;
    const addedBy = await ctx.db.get(row.addedBy);
    return {
      _id: row._id,
      tokenPrefix: row.tokenPrefix,
      teamName: row.teamName,
      addedAt: row.addedAt,
      addedBy: addedBy ? { _id: addedBy._id, name: addedBy.name, email: addedBy.email } : null,
    };
  },
});

/** Disconnects the workspace's Slack. Admin+. */
export const remove = mutation({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, args) => {
    await withWorkspaceAccess(ctx, args.workspaceId, { requireRole: "admin" });
    const row = await ctx.db
      .query("slackTokens")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", args.workspaceId))
      .unique();
    if (!row) throw new ConvexError("This workspace has no Slack connection");
    await ctx.db.delete(row._id);
    return null;
  },
});
