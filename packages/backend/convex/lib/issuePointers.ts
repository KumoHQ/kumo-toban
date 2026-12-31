import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { milestoneMismatch } from "./milestones";
import type { sightOf } from "./visibility";

/**
 * An issue points only at what is in its own workspace and what the person
 * setting it (`sight`) can see, or it would show them another's names. An issue
 * (`issueId`) keeps the labels it has: a change sends them all back. A
 * milestone is one of the Project the issue is in, or goes to with this change.
 */
export async function assertPointers(
  ctx: QueryCtx,
  sight: Awaited<ReturnType<typeof sightOf>>,
  workspaceId: Id<"workspaces">,
  to: {
    issueId?: Id<"issues">;
    projectId?: Id<"projects"> | null;
    milestoneId?: Id<"milestones"> | null;
    cycleId?: Id<"cycles"> | null;
    parentIssueId?: Id<"issues"> | null;
    labelIds?: Id<"labels">[];
  },
) {
  function check(kind: string, doc: { workspaceId: Id<"workspaces"> } | null, isVisible = true) {
    if (doc?.workspaceId !== workspaceId || !isVisible) throw new ConvexError(`${kind} not found in this workspace`);
  }
  const seesProject = async (project: Doc<"projects"> | null) => !project || (await sight.project(project));

  if (to.projectId) {
    const project = await ctx.db.get(to.projectId);
    check("Project", project, await seesProject(project));
  }
  if (to.milestoneId) {
    const milestone = await ctx.db.get(to.milestoneId);
    check("Milestone", milestone, await seesProject(milestone && (await ctx.db.get(milestone.projectId))));
    const issue = to.projectId === undefined && to.issueId ? await ctx.db.get(to.issueId) : null;
    const problem = milestoneMismatch({ workspaceId, projectId: to.projectId ?? issue?.projectId }, milestone);
    if (problem) throw new ConvexError(problem);
  }
  if (to.cycleId) check("Cycle", await ctx.db.get(to.cycleId));
  if (to.parentIssueId) {
    const parent = await ctx.db.get(to.parentIssueId);
    check("Parent issue", parent, !parent || (await sight.issue(parent)));
  }
  const { issueId, labelIds = [] } = to;
  const has = issueId && labelIds.length ? await ctx.db.query("issueLabels").withIndex("by_issue", (q) => q.eq("issueId", issueId)).collect() : [];
  for (const labelId of labelIds) {
    const label = await ctx.db.get(labelId);
    check("Label", label, !label || has.some((row) => row.labelId === labelId) || (await sight.ofTeam(label)));
  }
}
