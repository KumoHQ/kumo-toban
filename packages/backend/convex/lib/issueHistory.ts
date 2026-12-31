import { stateCalled, teamLeft } from "./pastStates";
import { holderOf, type RoleField } from "./roles";
import type { WorkflowState } from "./statusMark";
import { shortDate } from "./dates";

export type Activity = {
  _id: string;
  _creationTime: number;
  type: string;
  field?: string;
  oldValue?: string;
  newValue?: string;
  fromTeamId?: string;
  actor?: { name?: string } | null;
};

/** One line of an issue's History, as a sentence. */
export type Change = {
  id: string;
  at: number;
  actor: string;
  text: string;
  /** What it was about, for the mark beside it. */
  kind: "handoff" | "status" | "created" | "moved" | "link" | "field";
  field?: string;
  /** The state it went to, when the kind is "status" and that state still exists. */
  state?: WorkflowState;
};

/** People by the Role they hold, as names: History has names, not ids. */
export type RoleNames = Partial<Record<RoleField | "assigneeId", string>>;

/** How History names the Roles. */
const ROLE_OF: Record<string, keyof RoleNames> = {
  "product lead": "productLeadId",
  designer: "designerId",
  developer: "developerId",
  QA: "qaId",
  assignee: "assigneeId",
};

const FIELDS: Record<string, string> = {
  "product lead": "the lead",
  QA: "QA",
  projectId: "the project",
  milestoneId: "the milestone",
  dueDate: "the due date",
  startDate: "the start date",
};

function valueText(field: string, value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (field === "dueDate" || field === "startDate") return shortDate(Number(value));
  if (field === "priority" && value === "none") return undefined;
  if (field === "priority" || field === "type") return value[0]!.toUpperCase() + value.slice(1);
  return value;
}

function fieldText({ field, oldValue, newValue }: Activity): string {
  // Bulk edits are logged without saying of what.
  if (!field) return "changed this issue";
  const name = FIELDS[field] ?? `the ${field}`;
  if (field === "description") return `changed ${name}`; // its values are whole documents
  const from = valueText(field, oldValue);
  const to = valueText(field, newValue);
  if (from && to) return `changed ${name} from ${from} to ${to}`;
  if (to) return `set ${name} to ${to}`;
  return from ? `removed ${name} (${from})` : `changed ${name}`;
}

/**
 * An issue's History in sentences, oldest first, without the comments. A
 * change of state that gives the issue to someone else says who got it. Who
 * held each Role then is read back from the History; which Role a state is for
 * is looked up as it is set today.
 */
export function changesOf({
  activities,
  people,
  team,
  statesByTeam,
}: {
  /** Oldest first. */
  activities: Activity[];
  /** Who holds each Role today. */
  people: RoleNames;
  /** Its Team today, by its key in `statesByTeam`. */
  team: string;
  statesByTeam: Map<string, WorkflowState[]>;
}): Change[] {
  let names = people;
  let teamThen = team;
  const changes: Change[] = [];

  for (const activity of [...activities].reverse()) {
    const { type, field, oldValue, newValue } = activity;
    if (type === "commented") continue;
    const actor = activity.actor?.name ?? "Someone";
    const line = { id: activity._id, at: activity._creationTime, actor, field };

    if (type === "created") {
      changes.push({ ...line, kind: "created", text: "created this issue" });
    } else if (type === "relation_added" || type === "relation_removed") {
      changes.push({ ...line, kind: "link", text: type === "relation_added" ? "linked another issue" : "removed a link to another issue" });
    } else if (type === "moved") {
      // A bulk move logs "Team · Status", one issue's move only the Team.
      const place = (value = "") => value.replace(/ · (.*)$/, " ($1)");
      changes.push({ ...line, kind: "moved", text: `moved this from ${place(oldValue)} to ${place(newValue)}` });
      teamThen = teamLeft(activity);
    } else if (field === "status") {
      const stateNamed = (name?: string) => stateCalled(statesByTeam.get(teamThen) ?? [], name, activity._creationTime);
      const state = stateNamed(newValue);
      const holder = holderOf(names, state)?.userId;
      if (holder && holder !== holderOf(names, stateNamed(oldValue))?.userId) {
        const text = holder === actor ? `took this (${newValue})` : `handed this to ${holder} (${newValue})`;
        changes.push({ ...line, kind: "handoff", text });
      } else {
        changes.push({ ...line, kind: "status", state, text: `moved this ${oldValue ? `from ${oldValue} ` : ""}to ${newValue}` });
      }
    } else {
      changes.push({ ...line, kind: "field", text: fieldText(activity) });
      const role = field && ROLE_OF[field];
      if (role) names = { ...names, [role]: oldValue };
    }
  }
  return changes.reverse();
}

export type FeedEntry<C> = { comment: C; changes?: undefined } | { comment?: undefined; changes: Change[] };

/** Comments and changes in the order they happened. The changes between two comments stay together. */
export function feedOf<C extends { _creationTime: number }>(comments: C[], changes: Change[]): FeedEntry<C>[] {
  const feed: FeedEntry<C>[] = [];
  const add = (change: Change) => {
    const run = feed[feed.length - 1]?.changes;
    const last = run?.[run.length - 1];
    // The same edit again, as when a description saves itself while it is written.
    if (run && last?.actor === change.actor && last.text === change.text) run[run.length - 1] = change;
    else if (run) run.push(change);
    else feed.push({ changes: [change] });
  };

  let next = 0;
  for (const comment of [...comments].sort((a, b) => a._creationTime - b._creationTime)) {
    while (next < changes.length && changes[next]!.at <= comment._creationTime) add(changes[next++]!);
    feed.push({ comment });
  }
  while (next < changes.length) add(changes[next++]!);
  return feed;
}
