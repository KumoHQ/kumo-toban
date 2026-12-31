import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { ROLE_FIELDS } from "@kumo-toban/backend/convex/lib/roles";
import { useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";

import { alertError } from "@/lib/errors";

type Changes = Omit<FunctionArgs<typeof api.issues.update>, "issueId">;

/**
 * Saves changes to an issue and shows them at once on its screen. When it can't save, the old values
 * come back and an alert says why "the <what>" didn't change. Returns whether it saved.
 */
export function useUpdateIssue(issueId: Id<"issues">) {
  const updateIssue = useMutation(api.issues.update).withOptimisticUpdate((store, { issueId: id, ...changes }) => {
    const issue = store.getQuery(api.issues.getForPhone, { issueId: id });
    if (!issue) return;
    const next = { ...issue };
    const { status, priority, dueDate, projectId, cycleId } = changes;
    if (status !== undefined) {
      const state = store.getQuery(api.workflows.listByTeam, { teamId: issue.teamId })?.find((s) => s.name === status);
      Object.assign(next, { status, statusType: state?.type ?? null, statusColor: state?.color ?? null, statusRole: state?.role });
    }
    if (priority !== undefined) next.priority = priority;
    if (dueDate !== undefined) next.dueDate = dueDate ?? undefined;
    const workspace = { workspaceId: issue.workspaceId };
    if (projectId !== undefined) next.project = store.getQuery(api.projects.list, workspace)?.find((p) => p._id === projectId) ?? null;
    if (cycleId !== undefined) next.cycle = store.getQuery(api.cycles.list, workspace)?.find((c) => c._id === cycleId) ?? null;
    next.roles = { ...issue.roles };
    for (const [role, field] of ROLE_FIELDS) {
      const userId = changes[field];
      if (userId === undefined) continue;
      next[field] = userId ?? undefined;
      const user = store.getQuery(api.members.list, workspace)?.find((member) => member.userId === userId)?.user;
      next.roles[role] = user ? { _id: user._id, name: user.name, email: user.email, avatarUrl: user.avatarUrl } : null;
    }
    store.setQuery(api.issues.getForPhone, { issueId: id }, next);
  });
  return async (what: string, changes: Changes) => {
    try {
      await updateIssue({ issueId, ...changes });
      return true;
    } catch (error) {
      alertError(`Couldn't change the ${what}`, error);
      return false;
    }
  };
}
