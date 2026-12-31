import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/** An issue points only at what is in its own workspace, or it would show another's names. */
export async function assertInWorkspace(
  ctx: MutationCtx,
  workspaceId: Id<"workspaces">,
  to: {
    projectId?: Id<"projects"> | null;
    milestoneId?: Id<"milestones"> | null;
    cycleId?: Id<"cycles"> | null;
    parentIssueId?: Id<"issues"> | null;
    labelIds?: Id<"labels">[];
  },
) {
  const pointers = [
    ["Project", to.projectId],
    ["Milestone", to.milestoneId],
    ["Cycle", to.cycleId],
    ["Parent issue", to.parentIssueId],
    ...(to.labelIds ?? []).map((id) => ["Label", id] as const),
  ] as const;
  for (const [kind, id] of pointers) {
    if (id && (await ctx.db.get(id))?.workspaceId !== workspaceId) throw new ConvexError(`${kind} not found in this workspace`);
  }
}
