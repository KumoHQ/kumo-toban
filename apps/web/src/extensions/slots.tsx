// What this copy adds to pages that every copy has.

import type { api } from "@kumo-toban/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import type { IssueDetail } from "@/components/issues/use-update-issue";

type Person = NonNullable<FunctionReturnType<typeof api.members.list>[number]["user"]>;

/** Beside an issue's "…" menu. */
export function IssueButtons(_props: { issue: IssueDetail }) {
  return null;
}

/** Under the form on someone's own profile page. */
export function ProfileFields(_props: { user: NonNullable<FunctionReturnType<typeof api.auth.getCurrentUser>> }) {
  return null;
}

/** In each person's row in the workspace's members, for staff. */
export function MemberFields(_props: { user: Person }) {
  return null;
}

/** What else a connected app can do, on the page where someone allows it. */
export function AppAccess() {
  return null;
}
