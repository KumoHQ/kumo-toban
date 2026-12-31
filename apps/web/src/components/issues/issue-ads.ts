import { type StatusMarkKind, statusMarkKind, type WorkflowState } from "@kumo-toban/backend/convex/lib/statusMark";

export { type StatusMarkKind, statusMarkKind, type WorkflowState, type WorkflowStateType } from "@kumo-toban/backend/convex/lib/statusMark";

const LIST_ORDER: Record<StatusMarkKind, number> = { design: 0, progress: 0, qa: 0, todo: 1, backlog: 2, done: 3, canceled: 4 };

/** Lists put work that is moving first and finished work last; states of one kind keep their order. */
export function inListOrder<S extends WorkflowState>(states: S[]): S[] {
  return [...states].sort((a, b) => LIST_ORDER[statusMarkKind(a)] - LIST_ORDER[statusMarkKind(b)]);
}

/** What a team's page shows of its issues. */
export type IssueTab = "active" | "backlog" | "all";

/** Whether an issue in this state is on the tab. `also` adds kinds that Active has in one view only. */
export function isInTab(state: Pick<WorkflowState, "type" | "role">, tab: IssueTab, also: StatusMarkKind[] = []): boolean {
  const kind = statusMarkKind(state);
  if (tab === "all") return true;
  if (tab === "backlog") return kind === "backlog";
  return also.includes(kind) || !["backlog", "done", "canceled"].includes(kind);
}
