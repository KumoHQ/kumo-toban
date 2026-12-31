import { api } from "@kumo-toban/backend/convex/_generated/api";
import { CREW_LABELS } from "@kumo-toban/backend/convex/lib/crew";
import { nextHandoff } from "@kumo-toban/backend/convex/lib/handoff";
import { statesByTeam, teamLeft } from "@kumo-toban/backend/convex/lib/pastStates";
import { holderOf } from "@kumo-toban/backend/convex/lib/roles";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";

import { useUpdateIssue } from "@/components/issue/update-issue";
import { showToast } from "@/lib/toast";

export type Issue = NonNullable<FunctionReturnType<typeof api.issues.getForPhone>>;
type State = FunctionReturnType<typeof api.workflows.listByTeam>[number];

/** The states an issue can move to, who has it in each, and the one that hands it on. */
export function useHandoffs(issue: Issue) {
  const states = useQuery(api.workflows.listByTeam, issue.canEdit ? { teamId: issue.teamId } : "skip");
  const update = useUpdateIssue(issue._id);

  const personIn = (state: State) => {
    const holder = holderOf(issue, state);
    return (holder && issue.roles[holder.role]) ?? undefined;
  };

  /** Moves it, says who has it then, and offers the way back. */
  async function moveTo(state: State) {
    const from = issue.status;
    if (state.name === from || !(await update("status", { status: state.name }))) return;
    const person = personIn(state);
    showToast({
      issueId: issue._id,
      person,
      text: person ? `${person.name} has it now` : `Moved to ${state.name}`,
      undo: () => void update("status", { status: from }),
    });
  }

  const next = states && nextHandoff(states, issue.status);
  return {
    states,
    personIn,
    moveTo,
    next: next && { state: next, label: next.role && next.type !== "completed" ? `Hand to ${CREW_LABELS[next.role]}` : `Move to ${next.name}` },
  };
}

/** An issue's History, with the Workflow states of its Team and of every Team it has been in. Null until all of it is here. */
export function useHistory(issue: Issue | null | undefined) {
  const activities = useQuery(api.activities.listHistory, issue ? { issueId: issue._id } : "skip");
  const teams = useQuery(api.teams.list, issue ? { workspaceId: issue.workspaceId } : "skip");
  const past = new Set((activities ?? []).flatMap((a) => (a.type === "moved" ? [teamLeft(a)] : [])));
  const relevant = teams?.filter((team) => team._id === issue?.teamId || past.has(team._id) || past.has(team.name));
  const states = useQuery(api.workflows.listByTeams, activities && relevant ? { teamIds: relevant.map((team) => team._id) } : "skip");
  if (!issue || !activities || !relevant || !states) return null;
  return {
    activities,
    team: issue.teamId as string,
    statesByTeam: statesByTeam(relevant.map((team) => ({ ...team, states: states.find((s) => s.teamId === team._id)?.states ?? [] }))),
  };
}
export type History = ReturnType<typeof useHistory>;
