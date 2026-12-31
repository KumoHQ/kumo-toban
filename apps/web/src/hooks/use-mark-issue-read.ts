"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import * as React from "react";

/** Opening an issue anywhere reads its notifications. */
export function useMarkIssueRead(issueId: Id<"issues"> | undefined) {
  const markRead = useMutation(api.notifications.markReadForIssue);
  React.useEffect(() => {
    // Nothing the reader asked for, so a failure goes to the console, not to a toast.
    if (issueId) markRead({ issueId }).catch(console.error);
  }, [issueId, markRead]);
}
