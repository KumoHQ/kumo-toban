/**
 * Read helpers shared by the slim issue reads the phone uses:
 * list rows without the description, and the
 * identifier lookup.
 */

import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

/**
 * Finds the Workflow state of each of `issues`, joined on (teamId, status
 * name) because names repeat across Teams.
 */
export async function workflowStateLookup(ctx: QueryCtx, issues: Doc<"issues">[]) {
  const teamIds = [...new Set(issues.map((i) => i.teamId))];
  const states = await Promise.all(
    teamIds.map((teamId) => ctx.db.query("workflowStates").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect()),
  );
  const byKey = new Map(states.flat().map((s) => [`${s.teamId}|${s.name}`, s]));
  return (issue: Doc<"issues">) => byKey.get(`${issue.teamId}|${issue.status}`);
}

/** What the web's issue rows show, for lists that aren't one team's (search, analytics). */
export async function listedIssueRows(ctx: QueryCtx, issues: Doc<"issues">[]) {
  const stateOf = await workflowStateLookup(ctx, issues);
  const teamIds = [...new Set(issues.map((i) => i.teamId))];
  const teams = new Map((await Promise.all(teamIds.map((id) => ctx.db.get(id)))).map((team) => [team?._id, team]));
  return issues.map((issue) => {
    const state = stateOf(issue);
    return {
      _id: issue._id,
      _creationTime: issue._creationTime,
      title: issue.title,
      identifier: issue.identifier,
      status: issue.status,
      statusType: state?.type,
      statusRole: state?.role,
      priority: issue.priority,
      type: issue.type ?? "story",
      teamId: issue.teamId,
      teamName: teams.get(issue.teamId)?.name,
      productLeadId: issue.productLeadId,
      designerId: issue.designerId,
      developerId: issue.developerId,
      qaId: issue.qaId,
      assigneeId: issue.assigneeId,
      dueDate: issue.dueDate,
      commentCount: issue.commentCount,
      sortOrder: issue.sortOrder,
    };
  });
}

/**
 * One list row per issue, without the description. `statusType` and
 * `statusColor` are the kind and color of the issue's Workflow state; `null`
 * when the Team has no state by that name. `statusRole` and the people say who
 * has the issue now (holderOf in lib/roles.ts).
 */
export async function slimIssueRows(ctx: QueryCtx, issues: Doc<"issues">[]) {
  const stateOf = await workflowStateLookup(ctx, issues);
  const teamNames = new Map<Id<"teams">, string | undefined>();
  const rows = [];
  for (const issue of issues) {
    if (!teamNames.has(issue.teamId)) teamNames.set(issue.teamId, (await ctx.db.get(issue.teamId))?.name);
    const state = stateOf(issue);
    rows.push({
      _id: issue._id,
      identifier: issue.identifier,
      title: issue.title,
      status: issue.status,
      statusType: state?.type ?? null,
      statusColor: state?.color ?? null,
      statusRole: state?.role,
      productLeadId: issue.productLeadId,
      designerId: issue.designerId,
      developerId: issue.developerId,
      qaId: issue.qaId,
      assigneeId: issue.assigneeId,
      commentCount: issue.commentCount,
      priority: issue.priority,
      dueDate: issue.dueDate,
      teamId: issue.teamId,
      teamName: teamNames.get(issue.teamId),
    });
  }
  return rows;
}

/**
 * The issue a workspace knows by `identifier` (any case), or null. Scoped to
 * the workspace because legacy identifiers ("DEV-13") repeat across them.
 */
export async function issueByIdentifier(
  ctx: QueryCtx,
  workspaceId: Id<"workspaces">,
  identifier: string,
): Promise<Doc<"issues"> | null> {
  return await ctx.db
    .query("issues")
    .withIndex("by_workspace_identifier", (q) =>
      q.eq("workspaceId", workspaceId).eq("identifier", identifier.toUpperCase()),
    )
    .unique();
}
