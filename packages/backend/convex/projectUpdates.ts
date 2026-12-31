/**
 * What people write about how a project is going. Anyone who can see the
 * project reads them; anyone who can also edit issues writes them.
 */

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { resolveAvatarUrl } from "./lib/auth";
import { visibleProject, visibleProjectOrThrow } from "./lib/visibility";

/** A project's updates with who wrote each, newest first; none when the project is hidden from the caller. */
export const list = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    if (!(await visibleProject(ctx, args.projectId))) return [];
    const updates = await ctx.db
      .query("projectUpdates")
      .withIndex("by_project", (q) => q.eq("projectId", args.projectId))
      .order("desc")
      .collect();
    return await Promise.all(
      updates.map(async (update) => {
        const author = await ctx.db.get(update.authorId);
        return {
          ...update,
          author: author && { _id: author._id, name: author.name, avatarUrl: await resolveAvatarUrl(ctx, author) },
        };
      }),
    );
  },
});

export const create = mutation({
  args: { projectId: v.id("projects"), body: v.string() },
  handler: async (ctx, args) => {
    const { project, user } = await visibleProjectOrThrow(ctx, args.projectId, "member");
    const body = args.body.trim();
    if (!body) throw new ConvexError("Write something first");
    return await ctx.db.insert("projectUpdates", {
      projectId: project._id,
      workspaceId: project.workspaceId,
      authorId: user._id,
      body,
    });
  },
});

export const remove = mutation({
  args: { updateId: v.id("projectUpdates") },
  handler: async (ctx, args) => {
    const update = await ctx.db.get(args.updateId);
    if (!update) throw new ConvexError("Update not found");
    const { user, role } = await visibleProjectOrThrow(ctx, update.projectId, "member");
    if (update.authorId !== user._id && role === "member") {
      throw new ConvexError("Only whoever wrote an update, or an admin, can delete it");
    }
    await ctx.db.delete(update._id);
  },
});
