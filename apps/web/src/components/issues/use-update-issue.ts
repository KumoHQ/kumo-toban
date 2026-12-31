import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { ROLE_FIELDS } from "@kumo-toban/backend/convex/lib/roles";
import { useMutation } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

/** An open issue, as its panel and its page load it. */
export type IssueDetail = FunctionReturnType<typeof api.issues.getById>;

/**
 * Saves changes to an issue and shows them at once. When it can't save, it puts
 * the old values back and says why. Returns whether it saved.
 */
export function useUpdateIssue(issueId: Id<"issues">) {
  const updateIssue = useMutation(api.issues.update).withOptimisticUpdate((store, { issueId: id, labelIds: _labels, ...changes }) => {
    const issue = store.getQuery(api.issues.getById, { issueId: id });
    if (!issue) return;
    const members = store.getQuery(api.members.list, { workspaceId: issue.workspaceId });
    const people = ROLE_FIELDS.filter(([, field]) => field in changes).map(([role, field]) => [
      role,
      members?.find((m) => m.userId === changes[field])?.user ?? null,
    ]);
    // Null clears a field, and a cleared field is not there.
    const fields = Object.entries(changes).map(([field, value]) => [field, value ?? undefined]);
    store.setQuery(api.issues.getById, { issueId: id }, { ...issue, ...Object.fromEntries([...fields, ...people]) });
  });
  return async (changes: Omit<FunctionArgs<typeof api.issues.update>, "issueId">) => {
    try {
      await updateIssue({ issueId, ...changes });
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update"));
      return false;
    }
  };
}
