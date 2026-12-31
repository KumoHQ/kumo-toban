import type { WorkflowState } from "@/components/issues/issue-ads";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { handedTo } from "@/lib/crew";

/** Where a card was dropped, and when. */
export type Move = { status: string; at: number };

/** The card as it will be once the move is saved. */
export function movedTo(issue: IssueRowData, { status, at }: Move, states: WorkflowState[] | undefined): IssueRowData {
  const state = states?.find((s) => s.name === status);
  if (!state) return issue;
  return { ...issue, status, statusType: state.type, statusRole: state.role, crew: handedTo(issue.crew, state.role), updatedAt: at };
}

/** What is saved, with the moves still being saved on top. */
export function withMoves(issues: IssueRowData[], moves: Map<string, Move>, states: WorkflowState[] | undefined) {
  return issues.map((issue) => {
    const move = moves.get(issue._id);
    return move && move.status !== issue.status ? movedTo(issue, move, states) : issue;
  });
}
