/**
 * The four Roles on an issue, and who has the issue now. No server imports, so
 * the web can use it too.
 */

import { v, type Infer } from "convex/values";

/** The four Roles in display order: their keys (as stored and returned) and issue fields. */
export const ROLE_FIELDS = [
  ["productLead", "productLeadId"],
  ["designer", "designerId"],
  ["developer", "developerId"],
  ["qa", "qaId"],
] as const;

export type RoleField = (typeof ROLE_FIELDS)[number][1];

export const roleValidator = v.union(v.literal("productLead"), v.literal("designer"), v.literal("developer"), v.literal("qa"));
export type Role = Infer<typeof roleValidator>;
export const ROLES: Role[] = ROLE_FIELDS.map(([role]) => role);

export const ROLE_NAMES: Record<Role, string> = { productLead: "Product Lead", designer: "Designer", developer: "Developer", qa: "QA" };

/**
 * Who has an issue now: whoever holds the Role its Workflow state names. When
 * nobody holds that Role the product lead has it (or the old single assignee,
 * on issues from before Roles). Null when the state names no Role, or when
 * there is no lead either.
 */
export function holderOf<Id extends string>(
  issue: Partial<Record<RoleField | "assigneeId", Id>>,
  state: { role?: Role } | undefined,
): { role: Role; userId: Id } | null {
  if (!state?.role) return null;
  const [, field] = ROLE_FIELDS.find(([role]) => role === state.role)!;
  const own = issue[field];
  if (own) return { role: state.role, userId: own };
  const lead = issue.productLeadId ?? issue.assigneeId;
  return lead ? { role: "productLead", userId: lead } : null;
}
