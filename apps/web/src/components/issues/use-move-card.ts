import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { getErrorMessage } from "@/lib/utils";

/** Saves where a card was dropped on an IssueBoard. */
export function useMoveCard() {
  const updateIssue = useMutation(api.issues.update);
  const updateSortOrder = useMutation(api.issues.updateSortOrder);
  return {
    onStatusChange: async (issueId: string, status: string) => {
      try {
        await updateIssue({ issueId: issueId as Id<"issues">, status });
        return true;
      } catch (error) {
        toast.error(getErrorMessage(error, "Failed to update status"));
        return false;
      }
    },
    onSortOrderChange: async (issueId: string, sortOrder: number) => {
      try {
        await updateSortOrder({ issueId: issueId as Id<"issues">, sortOrder });
      } catch (error) {
        toast.error(getErrorMessage(error, "Failed to reorder"));
      }
    },
  };
}
