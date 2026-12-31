import { ROLE_FIELDS, ROLES, type Role } from "@kumo-toban/backend/convex/lib/roles";
import { workflowFor } from "@kumo-toban/backend/convex/lib/workspaceTemplates";
import type { Priority } from "@/components/issues/priority-icon";
import { type Activity, changesOf } from "@/lib/activity";
import { type Crew, crewOf, type Person } from "@/lib/crew";
import { handoffSteps, nextHandoff } from "@/lib/handoff";

/**
 * Made-up issues that move the way real ones do, for the pages people see
 * before they have a workspace. The rules are the app's own; only the data is not.
 */

export const DEMO_STATES = workflowFor(ROLES);

// The ids pick the avatar colours: a different one for each.
const PEOPLE = new Map<string, Person>(
  [
    ["a", "Maya Rao"],
    ["b", "Ines Costa"],
    ["c", "Tomas Berg"],
    ["d", "Noor Haddad"],
    ["e", "Kenji Mori"],
    ["g", "Lena Fox"],
  ].map(([_id, name]) => [_id!, { _id: _id!, name }]),
);

export type DemoIssue = {
  id: string;
  priority: Priority;
  title: string;
  status: string;
  /** Lead, designer, developer, QA. */
  crew: (string | undefined)[];
};

export const DEMO_ISSUES: DemoIssue[] = [
  { id: "APP-48", priority: "urgent", title: "Uploads stop when the connection drops", status: "In QA", crew: ["a", undefined, "c", "d"] },
  { id: "APP-52", priority: "high", title: "Keep a draft when the tab is closed", status: "In Progress", crew: ["a", "b", "c", "d"] },
  { id: "APP-51", priority: "medium", title: "Show who else has the page open", status: "In Progress", crew: ["g", "b", "e", "d"] },
  { id: "APP-55", priority: "high", title: "Reset a password without calling support", status: "In Design", crew: ["a", "b", "e", "d"] },
  { id: "APP-57", priority: "medium", title: "A shorter form for new customers", status: "Todo", crew: ["g", "b", "c", "d"] },
  { id: "APP-49", priority: "low", title: "Copy a link to one comment", status: "Done", crew: ["g", undefined, "e", "d"] },
];

const rolesOf = (crew: DemoIssue["crew"]) => Object.fromEntries(ROLE_FIELDS.map(([, field], i) => [field, crew[i]]));

export function demoCrew(issue: DemoIssue): Crew {
  return crewOf({ ...rolesOf(issue.crew), statusRole: DEMO_STATES.find((s) => s.name === issue.status)?.role }, PEOPLE);
}

export function holderIn({ slots, holder }: Crew): Person | null {
  return slots.find((s) => s.role === holder)?.person ?? null;
}

/** Everything the demo shows about one issue: as if it had come through each state in turn. */
export function demoStory(issue: DemoIssue) {
  const nameOf = (id?: string) => (id ? PEOPLE.get(id)!.name! : undefined);
  const path = [DEMO_STATES.find((s) => s.name === "Todo")!];
  while (path.at(-1)!.name !== issue.status) path.push(nextHandoff(DEMO_STATES, path.at(-1)!.name)!);

  const activities: Activity[] = path.slice(1).map((state, i) => ({
    _id: state.name,
    _creationTime: i + 1,
    type: "updated",
    field: "status",
    oldValue: path[i]!.name,
    newValue: state.name,
    actor: { name: holderIn(demoCrew({ ...issue, status: path[i]!.name }))?.name },
  }));
  const statesByTeam = new Map([["", DEMO_STATES]]);
  const names = Object.fromEntries(Object.entries(rolesOf(issue.crew)).map(([field, id]) => [field, nameOf(id)]));
  const stageOf = new Map(
    handoffSteps({ issue: { ...rolesOf(issue.crew), _creationTime: 0, status: issue.status }, team: "", statesByTeam, activities }).map(
      (step) => [step.role, step.stage] as [Role, typeof step.stage],
    ),
  );
  return {
    crew: demoCrew(issue),
    stageOf,
    changes: changesOf({ activities, people: names, team: "", statesByTeam }),
  };
}
