import { api } from "@kumo-toban/backend/convex/_generated/api";
import { holderOf } from "@kumo-toban/backend/convex/lib/roles";
import { useQuery } from "convex/react";
import { toast } from "sonner";
import { CREW_LABELS } from "@/lib/crew";
import { nextHandoff, previousHandoff } from "@/lib/handoff";
import type { WorkflowState } from "@/components/issues/issue-ads";
import { type IssueDetail, useUpdateIssue } from "@/components/issues/use-update-issue";

/** The states an issue can move to, and who has it in each. */
export function useHandoffs(issue: IssueDetail) {
  const states = useQuery(api.workflows.listByTeam, { teamId: issue.teamId });
  const update = useUpdateIssue(issue._id);

  const personIn = (state: WorkflowState) => {
    const holder = holderOf(issue, state);
    return holder && issue[holder.role];
  };
  const move = (state: WorkflowState, verb?: string) => ({
    state,
    label: verb && state.role && state.type !== "completed" ? `${verb} ${CREW_LABELS[state.role]}` : `Move to ${state.name}`,
    person: personIn(state),
    run: async () => {
      const from = issue.status;
      if (!(await update({ status: state.name }))) return;
      const person = personIn(state);
      toast.success(person ? `${person.name ?? "They"} has it now` : `Moved to ${state.name}`, {
        action: { label: "Undo", onClick: () => void update({ status: from }) },
      });
    },
  });

  const next = states && nextHandoff(states, issue.status);
  const back = states && previousHandoff(states, issue.status);
  return {
    next: next ? move(next, "Hand to") : null,
    back: back ? move(back, "Hand back to") : null,
    others: (states ?? []).filter((s) => s.name !== issue.status && s !== next && s !== back).map((s) => move(s)),
  };
}
