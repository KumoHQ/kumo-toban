import { pastStates } from "./pastStates";
import { holderOf, ROLE_FIELDS, type Role } from "./roles";
import type { WorkflowState } from "./statusMark";
import type { IssueRoles } from "./crew";
import { daysBetween } from "./dates";

type State = WorkflowState & { position: number };
type Activity = { _creationTime: number; type: string; field?: string; oldValue?: string; newValue?: string; fromTeamId?: string };

export type HandoffStep = {
  role: Role;
  /** now: has the issue since `at`. past: passed it on at `at`. next: gets it from here. waiting: has not had it. */
  stage: "now" | "past" | "next" | "waiting";
  at?: number;
};

/** The state that passes the issue on: the first later one another Role has, or the first that completes it. */
export function nextHandoff<S extends State>(states: S[], status: string): S | null {
  const ordered = [...states].sort((a, b) => a.position - b.position);
  const at = ordered.findIndex((s) => s.name === status);
  const current = ordered[at];
  if (!current || current.type === "completed" || current.type === "cancelled") return null;
  return (
    ordered.slice(at + 1).find((s) => s.type === "completed" || (s.type !== "cancelled" && s.role && s.role !== current.role)) ?? null
  );
}

/** The state that hands the issue back: the nearest earlier one another Role has. */
export function previousHandoff<S extends State>(states: S[], status: string): S | null {
  const ordered = [...states].sort((a, b) => a.position - b.position);
  const at = ordered.findIndex((s) => s.name === status);
  if (at === -1) return null;
  return (
    ordered
      .slice(0, at)
      .reverse()
      .find((s) => s.role && s.role !== ordered[at]!.role && s.type !== "completed" && s.type !== "cancelled") ?? null
  );
}

/**
 * When each Role had the issue, read back from its History. A state's Role is
 * looked up as it is set today, and people as they are assigned today.
 */
export function handoffSteps({
  issue,
  team,
  statesByTeam,
  activities,
}: {
  issue: IssueRoles & { _creationTime: number; status: string };
  /** Its Team, by its key in `statesByTeam`. */
  team: string;
  statesByTeam: Map<string, State[]>;
  /** Oldest first. */
  activities: Activity[];
}): HandoffStep[] {
  // Newest first.
  const stretches = pastStates({ issue, states: statesByTeam.get(team) ?? [], statesByTeam, activities }).map(({ state, from, to }) => ({
    role: holderOf(issue, state)?.role,
    from,
    to,
  }));

  const now = stretches[0]!.role;
  const next = nextHandoff(statesByTeam.get(team) ?? [], issue.status);
  return ROLE_FIELDS.map(([role]) => {
    if (role === now) {
      const passed = stretches.findIndex((s) => s.role !== role);
      return { role, stage: "now", at: stretches[(passed === -1 ? stretches.length : passed) - 1]!.from };
    }
    if (role === next?.role && next.type !== "completed") return { role, stage: "next" };
    const last = stretches.find((s) => s.role === role);
    return last ? { role, stage: "past", at: last.to } : { role, stage: "waiting" };
  });
}

/** Day 1 is the day they got it, in the reader's own time zone. */
export function dayNumber(since: number, now: number): number {
  return daysBetween(since, now) + 1;
}

/** What a Role's cell says: "Has it, day 3", "Until Sep 14", "Next", "Not yet", "Skipped". */
export function stageText({ stage, at }: HandoffStep, isFinished: boolean, now = Date.now()) {
  switch (stage) {
    case "now":
      return `Has it, day ${dayNumber(at!, now)}`;
    case "past":
      return `Until ${new Date(at!).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
    case "next":
      return "Next";
    case "waiting":
      return isFinished ? "Skipped" : "Not yet";
  }
}

/** The Workflow state called `name`. A Team without it starts the issue where it starts all of them. */
export function startingState<S extends { name: string; isDefault?: boolean }>(states: S[] | undefined, name?: string): S | undefined {
  return states?.find((s) => s.name === name) ?? states?.find((s) => s.isDefault) ?? states?.[0];
}

/**
 * Whether a Team's workflow ever hands an issue to this Role. The lead always
 * counts, because the issue is theirs when nobody else has it. So does
 * everyone while no state names a Role.
 */
export function isRoleNeeded(states: { role?: Role }[] | undefined, role: Role): boolean {
  return role === "productLead" || !states?.some((s) => s.role) || states.some((s) => s.role === role);
}
