import type { FilterState } from "@/components/issues/issue-filters";
import { matchesSearch } from "@/lib/issue-search";

/** Filter value meaning "not in any milestone". */
export const NO_MILESTONE = "__none";

/** Filter value meaning "not in any project". */
export const NO_PROJECT = "__none";

/** How cards are ordered within a board's columns. */
export type BoardOrder = "manual" | "newest" | "oldest";

/** The board's `order` URL param: manual (drag order) unless newest or oldest. */
export function parseBoardOrder(param: string | null): BoardOrder {
  return param === "newest" || param === "oldest" ? param : "manual";
}

export const EMPTY_ISSUE_FILTERS: FilterState = {
  status: [],
  priority: [],
  assigneeId: [],
  labelId: [],
  type: [],
  dueDate: [],
  milestoneId: [],
  projectId: [],
  mentionedId: [],
};

/** Does the issue's newest comment tag any of these people (i.e. is it waiting on them)? */
export function isTaggedInLastComment(issue: { lastCommentMentionIds?: string[] }, userIds: string[]): boolean {
  return (issue.lastCommentMentionIds ?? []).some((id) => userIds.includes(id));
}

/** Parse the issue filter URL params (multi-select via getAll). */
export function parseIssueFilters(sp: { getAll(name: string): string[] }): FilterState {
  return {
    status: sp.getAll("status"),
    priority: sp.getAll("priority") as FilterState["priority"],
    assigneeId: sp.getAll("assigneeId"),
    labelId: sp.getAll("labelId"),
    type: sp.getAll("type"),
    dueDate: sp.getAll("dueDate"),
    milestoneId: sp.getAll("milestoneId"),
    projectId: sp.getAll("projectId"),
    mentionedId: sp.getAll("mentionedId"),
  };
}

/**
 * Apply the issue filters + search to a raw issue array (no map, no sort).
 * `now` is injectable for deterministic tests.
 */
export function applyIssueFilters<T extends Record<string, any>>(
  issues: T[],
  filters: FilterState,
  search: string,
  now: number = Date.now(),
): T[] {
  let result = issues;

  if (filters.workspaceId?.length) {
    result = result.filter((i) => filters.workspaceId?.includes(i.workspaceId));
  }
  if (filters.teamId?.length) {
    result = result.filter((i) => filters.teamId?.includes(i.teamId));
  }
  if (filters.status.length > 0) {
    result = result.filter((i) => filters.status.includes(i.status));
  }
  if (filters.priority.length > 0) {
    result = result.filter((i) => filters.priority.includes(i.priority));
  }
  if (filters.assigneeId.length > 0) {
    result = result.filter((i) => {
      const roleIds = [i.productLeadId, i.designerId, i.developerId, i.qaId, i.assigneeId].filter(Boolean);
      return roleIds.some((id: string) => filters.assigneeId.includes(id));
    });
  }
  if (filters.milestoneId.length > 0) {
    // NO_MILESTONE is a real choice, not an absent one: "what work has not
    // been placed in a milestone yet" is the gap a plan gets checked against.
    result = result.filter((i) =>
      i.milestoneId
        ? filters.milestoneId.includes(i.milestoneId)
        : filters.milestoneId.includes(NO_MILESTONE),
    );
  }
  if (filters.projectId.length > 0) {
    result = result.filter((i) =>
      i.projectId ? filters.projectId.includes(i.projectId) : filters.projectId.includes(NO_PROJECT),
    );
  }
  if (filters.mentionedId.length > 0) {
    result = result.filter((i) => isTaggedInLastComment(i, filters.mentionedId));
  }
  if (filters.labelId.length > 0) {
    result = result.filter((i) => (i.labelIds ?? []).some((id: string) => filters.labelId.includes(id)));
  }
  if (filters.type.length > 0) {
    result = result.filter((i) => filters.type.includes(i.type ?? "story"));
  }
  if (filters.dueDate.length > 0) {
    const todayEnd = new Date(now);
    todayEnd.setHours(23, 59, 59, 999);
    const weekEnd = new Date(now);
    weekEnd.setDate(weekEnd.getDate() + (7 - weekEnd.getDay()));
    weekEnd.setHours(23, 59, 59, 999);
    const monthEnd = new Date(now);
    monthEnd.setMonth(monthEnd.getMonth() + 1, 0);
    monthEnd.setHours(23, 59, 59, 999);

    result = result.filter((i) => {
      if (filters.dueDate.includes("no_date") && !i.dueDate) return true;
      if (!i.dueDate) return false;
      if (filters.dueDate.includes("overdue") && i.dueDate < now) return true;
      if (filters.dueDate.includes("today") && i.dueDate <= todayEnd.getTime() && i.dueDate >= now) return true;
      if (filters.dueDate.includes("this_week") && i.dueDate <= weekEnd.getTime()) return true;
      if (filters.dueDate.includes("this_month") && i.dueDate <= monthEnd.getTime()) return true;
      return false;
    });
  }

  if (search.trim()) {
    result = result.filter((i) => matchesSearch(i, search));
  }

  return result;
}
