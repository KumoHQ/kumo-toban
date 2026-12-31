/**
 * Which Workflow states an issue has been in, read back from its activities.
 * They name the state as it was called at the time. No server imports, so the
 * web can use it too.
 */

type State = {
  _creationTime?: number;
  name: string;
  /** What it was called before, and until when. */
  formerNames?: { name: string; until: number }[];
};

/** The state a Team called `name` at a moment, or calls it now. Names are taken over: a new state can have an old one's. */
export function stateCalled<S extends State>(states: S[], name: string | undefined, at = Infinity): S | undefined {
  const wasCalled = (state: S) => {
    let since = state._creationTime ?? 0;
    return [...(state.formerNames ?? []), { name: state.name, until: Infinity }].some((called) => {
      const isIt = called.name === name && since < at && at <= called.until;
      since = called.until;
      return isIt;
    });
  };
  // The first issues are older than the states, so one that never had another name counts from before it was made.
  return states.find(wasCalled) ?? states.find((state) => state.name === name && !state.formerNames?.length);
}

/**
 * The states of each Team under its id, and under its name too for the Team
 * moves that were logged without the id. Not when Teams share the name.
 */
export function statesByTeam<S>(teams: { _id: string; name: string; states: S[] }[]): Map<string, S[]> {
  const isShared = (name: string) => teams.filter((team) => team.name === name).length > 1;
  return new Map(teams.flatMap(({ _id, name, states }) => (isShared(name) ? [[_id, states]] : [[_id, states], [name, states]]) as [string, S[]][]));
}

/** The key in `statesByTeam` of the Team an issue left with this move. */
export const teamLeft = ({ fromTeamId, oldValue }: { fromTeamId?: string; oldValue?: string }): string =>
  fromTeamId ?? (oldValue ?? "").split(" · ")[0]!;

/**
 * The stretches of time an issue spent in one state, newest first; the newest
 * ends at Infinity. `state` is absent when it, or its Team, is gone or hidden.
 */
export function pastStates<S extends State>({
  issue,
  states,
  statesByTeam: byTeam,
  activities,
}: {
  issue: { _creationTime: number; status: string };
  /** Those of the Team it is in. */
  states: S[];
  /** Those of the Teams it was in before, as `statesByTeam` gives them. */
  statesByTeam: Map<string, S[]>;
  /** Oldest first. */
  activities: { _creationTime: number; type: string; field?: string; oldValue?: string; newValue?: string; fromTeamId?: string }[];
}): { state: S | undefined; from: number; to: number }[] {
  const stretches: { state: S | undefined; from: number; to: number }[] = [];
  let state = stateCalled(states, issue.status);
  let to = Infinity;
  const close = (from: number) => {
    stretches.push({ state, from, to });
    to = from;
  };
  for (const activity of [...activities].reverse()) {
    const { _creationTime: at, type, field, oldValue, newValue } = activity;
    if (type === "updated" && field === "status") {
      // One issue's Team move used not to log the status it left; the change before it does.
      state ??= stateCalled(states, newValue, at);
      close(at);
      state = stateCalled(states, oldValue, at);
    } else if (type === "moved") {
      close(at);
      states = byTeam.get(teamLeft(activity)) ?? [];
      state = stateCalled(states, (oldValue ?? "").split(" · ")[1], at);
    }
  }
  close(issue._creationTime);
  return stretches;
}
