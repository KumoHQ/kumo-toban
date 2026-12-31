/**
 * Milestones: a project's checkpoints, each holding some of that project's
 * issues. Shared by the web mutations (projects.ts) and the MCP (api/internal.ts).
 */

import { ConvexError } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

/**
 * Why an issue can't sit in this milestone, or null. A milestone belongs to
 * one project, so only that project's issues can be in it.
 */
export function milestoneMismatch(
  issue: { workspaceId: string; projectId?: string },
  milestone: { workspaceId: string; projectId: string; name: string } | null,
): string | null {
  if (!milestone || milestone.workspaceId !== issue.workspaceId) return "Milestone not found in this workspace.";
  if (issue.projectId !== milestone.projectId) {
    return `Milestone "${milestone.name}" belongs to another project (${milestone.projectId}): move the issue into that project too, or pick a milestone of its own project.`;
  }
  return null;
}

function cleanName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new ConvexError("A milestone needs a name");
  return trimmed;
}

/** Adds a milestone after the project's last one. */
export async function insertMilestone(ctx: MutationCtx, project: Doc<"projects">, name: string, targetDate?: number) {
  const existing = await ctx.db
    .query("milestones")
    .withIndex("by_project", (q) => q.eq("projectId", project._id))
    .collect();
  const maxSort = existing.reduce((max, m) => Math.max(max, m.sortOrder), 0);
  return await ctx.db.insert("milestones", {
    projectId: project._id,
    workspaceId: project.workspaceId,
    name: cleanName(name),
    targetDate,
    sortOrder: maxSort + 1000,
  });
}

/** Renames a milestone or moves its target date (null clears the date). */
export async function patchMilestone(
  ctx: MutationCtx,
  milestone: Doc<"milestones">,
  changes: { name?: string; targetDate?: number | null },
) {
  const updates: Partial<Doc<"milestones">> = {};
  if (changes.name !== undefined) updates.name = cleanName(changes.name);
  if (changes.targetDate !== undefined) updates.targetDate = changes.targetDate ?? undefined;
  if (Object.keys(updates).length > 0) await ctx.db.patch(milestone._id, updates);
}

/** Deletes a milestone. Its issues stay in the project, just without a milestone. Returns how many were unlinked. */
export async function deleteMilestone(ctx: MutationCtx, milestone: Doc<"milestones">): Promise<number> {
  const issues = await ctx.db
    .query("issues")
    .withIndex("by_milestone", (q) => q.eq("milestoneId", milestone._id))
    .collect();
  const now = Date.now();
  await Promise.all(issues.map((issue) => ctx.db.patch(issue._id, { milestoneId: undefined, updatedAt: now })));
  await ctx.db.delete(milestone._id);
  return issues.length;
}
