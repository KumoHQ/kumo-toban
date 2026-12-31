import type { Role } from "@kumo-toban/backend/convex/lib/roles";
import { crewOf, type IssueRoles, type Person } from "@/lib/crew";
import type { WorkflowState, WorkflowStateType } from "@/components/issues/issue-ads";
import type { SortBy } from "@/components/issues/issue-filters";
import type { IssueType } from "@/components/issues/issue-type-icon";
import type { IssueLabel } from "@/components/issues/label-chip";
import type { Priority } from "@/components/issues/priority-icon";

/** What `issues.list` and `issues.listAll` both return. */
type ListedIssue = IssueRoles & {
  _id: string;
  _creationTime: number;
  identifier: string;
  title: string;
  status: string;
  statusType?: WorkflowStateType;
  statusRole?: Role;
  priority: Priority;
  type?: IssueType;
  labelIds?: string[];
  dueDate?: number;
  commentCount?: number;
  sortOrder: number;
  updatedAt?: number;
  isArchived?: boolean;
  parentIssueId?: string;
  parentIssueIdentifier?: string;
  teamId: string;
  teamName?: string;
  milestoneId?: string;
  milestoneName?: string;
  workspace?: { name: string; slug: string } | null;
};

/** What a row or a board card draws. */
export type IssueRowData = ReturnType<typeof issueRows>[number] & { subIssues?: { done: number; total: number } };

export function issueRows(issues: ListedIssue[], people: Map<string, Person>, labels: IssueLabel[] = []) {
  const labelById = new Map(labels.map((l) => [l._id, l]));
  return issues.map((issue) => ({
    _id: issue._id,
    identifier: issue.identifier,
    title: issue.title,
    status: issue.status,
    statusType: issue.statusType,
    statusRole: issue.statusRole,
    priority: issue.priority,
    type: issue.type ?? "story",
    labels: (issue.labelIds ?? []).flatMap((id) => labelById.get(id) ?? []),
    crew: crewOf(issue, people),
    dueDate: issue.dueDate,
    commentCount: issue.commentCount ?? 0,
    sortOrder: issue.sortOrder,
    creationTime: issue._creationTime,
    updatedAt: issue.updatedAt,
    isArchived: issue.isArchived,
    parentIssueId: issue.parentIssueId,
    parentIssueIdentifier: issue.parentIssueIdentifier,
    teamId: issue.teamId,
    teamName: issue.teamName,
    milestoneId: issue.milestoneId,
    milestoneName: issue.milestoneName,
    workspace: issue.workspace,
  }));
}

/** Counts each issue's sub-issues among `rows`, so pass every issue of the team, not a filtered list. */
export function withSubIssueCounts(rows: IssueRowData[]): IssueRowData[] {
  const counts = new Map<string, { done: number; total: number }>();
  for (const { parentIssueId, statusType } of rows) {
    if (!parentIssueId) continue;
    const count = counts.get(parentIssueId) ?? { done: 0, total: 0 };
    count.total += 1;
    if (statusType === "completed") count.done += 1;
    counts.set(parentIssueId, count);
  }
  return rows.map((row) => ({ ...row, subIssues: counts.get(row._id) }));
}

/** The Workflow states the issues are in, for lists that span teams. The first team's wins where a name repeats. */
export function statesOf(issues: { status: string; statusType?: WorkflowStateType; statusRole?: Role }[]): WorkflowState[] {
  const byName = new Map<string, WorkflowState>();
  for (const { status, statusType, statusRole } of issues) {
    if (!byName.has(status)) byName.set(status, { name: status, type: statusType, role: statusRole });
  }
  return [...byName.values()];
}

const PRIORITY_ORDER: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };

export function sortIssueRows<T extends IssueRowData>(rows: T[], sortBy: SortBy): T[] {
  return [...rows].sort((a, b) => {
    switch (sortBy) {
      case "dueDate":
        return (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity) || 0; // both undated: Infinity - Infinity is NaN
      case "created":
        return b.creationTime - a.creationTime;
      case "updated":
        return (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
      default:
        return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    }
  });
}
