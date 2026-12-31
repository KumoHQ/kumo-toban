import type { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import type { FunctionArgs } from "convex/server";
import type { IssueDetail } from "@/components/issues/use-update-issue";

export { isRoleNeeded, startingState } from "@kumo-toban/backend/convex/lib/handoff";

/** What the New issue form sets besides the text. The Team and state stay open until someone picks. */
export type NewIssue = Partial<Omit<FunctionArgs<typeof api.issues.create>, "workspaceId" | "title" | "description" | "parentIssueId">>;

/** The first of `wanted` that is there, or else the first there is. */
export function firstThere<T extends { _id: string }>(all: T[] | undefined, ...wanted: (string | null | undefined)[]): T | undefined {
  for (const id of wanted) {
    const match = id && all?.find((item) => item._id === id);
    if (match) return match;
  }
  return all?.[0];
}

/**
 * What a duplicate takes from its original. Not the title, which must always
 * change, nor the dates: a copy of an overdue issue would start overdue.
 */
export function copyOf(issue: IssueDetail): NewIssue {
  const { teamId, type, priority, projectId, milestoneId, cycleId, productLeadId, designerId, developerId, qaId } = issue;
  return {
    teamId, type, priority, projectId, milestoneId, cycleId, productLeadId, designerId, developerId, qaId,
    labelIds: (issue.labels as { _id: Id<"labels"> }[]).map((l) => l._id),
  };
}
