import { holderOf, ROLE_FIELDS, type Role, type RoleField } from "./roles";

export type Person = { _id: string; name?: string; avatarUrl?: string };

/** An issue's four Roles in display order, and the Role of whoever has it now. */
export type Crew = { slots: { role: Role; person: Person | null }[]; holder: Role | null };

/** The short names the crew and handoff strips use. */
export const CREW_LABELS: Record<Role, string> = { productLead: "Lead", designer: "Design", developer: "Dev", qa: "QA" };

export type IssueRoles = Partial<Record<RoleField | "assigneeId", string>>;

export function crewOf(issue: IssueRoles & { statusRole?: Role }, personById: Map<string, Person>): Crew {
  return {
    slots: ROLE_FIELDS.map(([role, field]) => {
      // The old single assignee counts as the lead, as in holderOf.
      const id = issue[field] ?? (role === "productLead" ? issue.assigneeId : undefined);
      return { role, person: id ? (personById.get(id) ?? { _id: id }) : null };
    }),
    holder: holderOf(issue, { role: issue.statusRole })?.role ?? null,
  };
}

/** The person who has the issue now. */
export const holderIn = (crew: Crew | undefined) => crew?.slots.find((s) => s.role === crew.holder)?.person ?? undefined;

/** The crew once the issue is in a state for `role`: who has it then, by the rule of holderOf. */
export function handedTo({ slots }: Crew, role: Role | undefined): Crew {
  const isTaken = (r: Role) => slots.some((s) => s.role === r && s.person);
  return { slots, holder: !role ? null : isTaken(role) ? role : isTaken("productLead") ? "productLead" : null };
}

/** Which of the seven solid people colours is someone's (apps/web/DESIGN.md), 0 to 6. */
export function avatarIndex(userId: string): number {
  let sum = 0;
  for (const char of userId) sum += char.charCodeAt(0);
  return sum % 7;
}

/** Members (as `members.list` returns them) by user id. */
export function peopleById(members: { userId: string; user?: Person | null }[] | undefined): Map<string, Person> {
  return new Map((members ?? []).flatMap((m) => (m.user ? [[m.userId, m.user] as const] : [])));
}
