"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { ArrowLeft, Calendar, Check, RefreshCw } from "lucide-react";
import Link from "next/link";
import { CommentBody } from "@/components/issues/comment-body";
import { HandoffStrip, HandOnButton } from "@/components/issues/handoff-strip";
import { IssueActivityFeed } from "@/components/issues/issue-activity-feed";
import { IssueComposer, IssueErrorBoundary, IssueProblem } from "@/components/issues/issue-detail";
import { PriorityIcon, priorityConfig } from "@/components/issues/priority-icon";
import { StatusMark } from "@/components/issues/status-mark";
import type { IssueDetail } from "@/components/issues/use-update-issue";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { formatRelativeDate } from "@/lib/date-utils";
import { cn } from "@/lib/utils";
import type { Notification } from "@/components/notifications/notification-row";

/** The issue a notification is about, with enough to answer it from here. */
export function NotificationPreview({
  notification,
  newComments,
  onMarkRead,
  onBack,
}: {
  notification: Notification;
  /** Comments on this issue that arrived since the reader last looked. */
  newComments: string[];
  onMarkRead: () => void;
  /** To the list, where there is only room for one of the two. */
  onBack: () => void;
}) {
  const { slug } = useWorkspace();
  const { issueId, issueIdentifier, read } = notification;

  return (
    <>
      <header className="flex h-[52px] shrink-0 items-center gap-1 border-b pr-4 pl-5">
        <Button variant="ghost" size="icon-sm" className="-ml-2 lg:hidden" aria-label="Back to the inbox" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <span className="text-[13px] text-muted-foreground tabular-nums">{issueIdentifier}</span>
        <div className="ml-auto flex items-center gap-2">
          {!read && (
            <Button variant="ghost" size="sm" onClick={onMarkRead}>
              <Check />
              Mark read
            </Button>
          )}
          {issueIdentifier && (
            <Button
              variant="secondary"
              size="sm"
              nativeButton={false}
              render={<Link href={`/${slug}/issue/${issueIdentifier}` as any} />}
            >
              Open issue
            </Button>
          )}
        </div>
      </header>
      {issueId && issueIdentifier ? (
        <IssueErrorBoundary key={issueId}>
          <Preview key={notification._id} issueId={issueId} notification={notification} newComments={newComments} />
        </IssueErrorBoundary>
      ) : (
        <IssueProblem title="Issue not found" description="The issue this was about was deleted, or you can no longer see it." />
      )}
    </>
  );
}

function Preview({
  issueId,
  notification,
  newComments,
}: {
  issueId: Id<"issues">;
  notification: Notification;
  newComments: string[];
}) {
  const issue = useQuery(api.issues.getById, { issueId });
  const comments = useQuery(api.comments.listByIssue, { issueId });
  const me = useQuery(api.auth.getCurrentUser);
  const commentId = notification.data?.commentId as string | undefined;

  // The feed scrolls to its comment as it appears, so what is above it comes first.
  if (!issue || !comments) {
    return (
      <div className={cn(COLUMN, "flex flex-col gap-5")} aria-busy="true" aria-label="Loading the issue">
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-[94px] w-full rounded-lg" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className={cn(COLUMN, "flex flex-col gap-5")}>
          <h2 className="text-xl font-semibold tracking-tight text-balance break-words xl:text-2xl">{issue.title}</h2>
          <HandoffStrip issue={issue} />
          <Facts issue={issue} />
          {/* A comment is read as part of its thread; anything else needs to say what the issue is. */}
          {!commentId && issue.description && <CommentBody html={issue.description} />}
          {(commentId || comments.length > 0) && (
            <IssueActivityFeed
              comments={comments}
              currentUserId={me?._id}
              newIds={newComments}
              focusId={commentId}
              empty="The comment was deleted."
            />
          )}
        </div>
      </div>
      {/* While a comment is being written it takes the whole line. */}
      <footer className="group/footer mx-auto flex w-full max-w-[832px] shrink-0 items-end gap-2 px-5 pt-2 pb-5 xl:px-10 [&>:first-child]:flex-1">
        <IssueComposer issue={issue} compact />
        <HandOnButton issue={issue} className="group-has-data-open/footer:hidden" />
      </footer>
    </>
  );
}

const COLUMN = "mx-auto w-full max-w-[832px] px-5 py-6 xl:px-10";

/** Where the issue stands, on one line. "Open issue" is where to change it. */
function Facts({ issue }: { issue: IssueDetail }) {
  const { workspaceId } = useWorkspace();
  const state = useQuery(api.workflows.listByTeam, { teamId: issue.teamId })?.find((s) => s.name === issue.status);
  const cycle = useQuery(api.cycles.list, issue.cycleId ? { workspaceId } : "skip")?.find((c) => c._id === issue.cycleId);
  const isFinished = state?.type === "completed" || state?.type === "cancelled";
  const due = issue.dueDate ? formatRelativeDate(issue.dueDate) : null;
  return (
    <ul
      aria-label="Details"
      className="flex flex-wrap gap-x-6 gap-y-2 border-b pb-5 text-[13px] [&>li]:flex [&>li]:items-center [&>li]:gap-2 [&_svg]:size-4 [&_svg]:shrink-0"
    >
      <li>
        <StatusMark type={state?.type} role={state?.role} />
        {issue.status}
      </li>
      {issue.priority !== "none" && (
        <li>
          <PriorityIcon priority={issue.priority} />
          {priorityConfig[issue.priority].label}
        </li>
      )}
      {due && (
        <li className={cn(due.overdue && !isFinished && "font-medium text-destructive")}>
          <Calendar aria-hidden className="text-muted-foreground" />
          <span className="sr-only">Due</span>
          {due.text}
        </li>
      )}
      {cycle && (
        <li>
          <RefreshCw aria-hidden className="text-muted-foreground" />
          {cycle.name}
        </li>
      )}
    </ul>
  );
}
