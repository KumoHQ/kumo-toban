"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { ROLE_FIELDS } from "@kumo-toban/backend/convex/lib/roles";
import { useMutation, useQuery } from "convex/react";
import { AlertCircle, Archive, ArchiveRestore, Bot, Copy, MoreHorizontal, MoveRight, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useCreateIssue } from "@/components/create-issue-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWorkspace } from "@/components/workspace-provider";
import { useStoredValue } from "@/hooks/use-stored-value";
import { changesOf } from "@/lib/activity";
import { cn, getErrorMessage } from "@/lib/utils";
import { CommentComposer } from "@/components/issues/comment-composer";
import { useStatesByTeam } from "@/components/issues/handoff-strip";
import { IssueActivityFeed } from "@/components/issues/issue-activity-feed";
import { IssueAiChat } from "@/components/issues/issue-ai-chat";
import { IssueDescriptionEditor } from "@/components/issues/issue-description-editor";
import { MoveIssuesDialog } from "@/components/issues/move-issues-dialog";
import { type IssueDetail, useUpdateIssue } from "@/components/issues/use-update-issue";
import { IssueButtons } from "@/extensions/slots";

// The parts the issue panel and an issue's own page share.

/** The people a comment or description can mention. */
function useMentionUsers() {
  const { workspaceId } = useWorkspace();
  const members = useQuery(api.members.list, { workspaceId });
  return (members ?? []).map((m) => ({
    id: m.userId as string,
    name: m.user?.name ?? m.user?.email ?? "Unknown",
    avatarUrl: m.user?.avatarUrl ?? undefined,
  }));
}

/** The title, edited in place. The E key starts it from anywhere. */
export function IssueTitle({ issue, className }: { issue: IssueDetail; className?: string }) {
  const update = useUpdateIssue(issue._id);
  const ref = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    function edit() {
      ref.current?.focus();
      if (ref.current) getSelection()?.selectAllChildren(ref.current);
    }
    document.addEventListener("issue-edit-title", edit);
    return () => document.removeEventListener("issue-edit-title", edit);
  }, []);

  async function save(element: HTMLElement) {
    const title = element.textContent?.trim();
    if (title === issue.title) return;
    if (!title || !(await update({ title }))) element.textContent = issue.title;
  }

  return (
    <h1
      ref={ref}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      onBlur={(e) => save(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Escape") e.currentTarget.textContent = issue.title;
        if (e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={cn(
        "-mx-1.5 cursor-text rounded-sm px-1.5 font-semibold tracking-tight text-balance break-words outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {issue.title}
    </h1>
  );
}

export function IssueDescription({ issue }: { issue: IssueDetail }) {
  const update = useUpdateIssue(issue._id);
  return (
    <section className="[&_.tiptap]:min-h-0 [&_.tiptap>:first-child]:mt-0 [&_.tiptap>:last-child]:mb-0">
      {/* Lines its text up with everything else; the border shows only on hover and while editing. */}
      <div className="-mx-[13px] -my-2">
        <IssueDescriptionEditor
          content={issue.description}
          onSave={(description) => update({ description })}
          issueId={issue._id}
          members={useMentionUsers()}
        />
      </div>
    </section>
  );
}

/** The box a comment is written in. */
export function IssueComposer({ issue, compact }: { issue: IssueDetail; compact?: boolean }) {
  const createComment = useMutation(api.comments.create);
  return (
    <CommentComposer
      compact={compact}
      issueId={issue._id}
      members={useMentionUsers()}
      onSubmit={async (body) => {
        try {
          await createComment({ issueId: issue._id, body });
          // The panel's box stays put while the comment lands at the end of a long issue.
          if (compact) toast.success("Comment added");
          return true;
        } catch (error) {
          toast.error(getErrorMessage(error, "Failed to add comment"));
          return false;
        }
      }}
    />
  );
}

/** What was said and done, in one feed, and the AI agent. `composer` goes under the feed. */
export function IssueActivity({ issue, composer }: { issue: IssueDetail; composer?: React.ReactNode }) {
  const comments = useQuery(api.comments.listByIssue, { issueId: issue._id });
  const activities = useQuery(api.activities.listByIssue, { issueId: issue._id });
  const teamStates = useStatesByTeam(issue, activities);
  const me = useQuery(api.auth.getCurrentUser);
  const [tab, setTab] = React.useState("activity");
  const [stored, store] = useStoredValue("kumo:comments-only");
  const commentsOnly = stored === "true";

  const people = Object.fromEntries(ROLE_FIELDS.map(([role, field]) => [field, issue[role]?.name]));
  const changes = !commentsOnly && activities && teamStates ? changesOf({ activities, people, ...teamStates }) : [];

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <div className="flex items-center justify-between gap-2">
        <TabsList variant="line" className="-ml-1.5">
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="ai-agent">
            <Bot className="size-3.5" />
            AI agent
          </TabsTrigger>
        </TabsList>
        {tab === "activity" && (
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={commentsOnly}
            onClick={() => store(String(!commentsOnly))}
            className="font-normal aria-pressed:bg-accent aria-pressed:text-foreground"
          >
            Comments only
          </Button>
        )}
      </div>
      <TabsContent value="activity" className="flex flex-col gap-4 pt-1">
        <IssueActivityFeed
          comments={comments}
          changes={changes}
          isLoading={!comments || (!commentsOnly && !teamStates)}
          currentUserId={me?._id}
        />
        {composer}
      </TabsContent>
      <TabsContent value="ai-agent">
        <IssueAiChat issueId={issue._id} agentThreadId={issue.agentThreadId} />
      </TabsContent>
    </Tabs>
  );
}

/** Any buttons this copy adds, and the "…" menu. `onLeave` takes the reader off an issue that is about to be deleted. */
export function IssueMenu({ issue, onLeave }: { issue: IssueDetail; onLeave: () => void }) {
  const { workspaceId, role } = useWorkspace();
  const { openCreateIssue } = useCreateIssue();
  const me = useQuery(api.auth.getCurrentUser);
  const archiveIssue = useMutation(api.issues.archive);
  const unarchiveIssue = useMutation(api.issues.unarchive);
  const deleteIssue = useMutation(api.issues.remove);
  const [dialog, setDialog] = React.useState<"move" | "delete" | null>(null);

  const canDelete = role === "admin" || role === "owner" || (me && issue.creatorId === me._id);

  async function run(action: () => Promise<unknown>, done: string, failed: string) {
    try {
      await action();
      toast.success(done);
    } catch (error) {
      toast.error(getErrorMessage(error, failed));
    }
  }

  return (
    <>
      <IssueButtons issue={issue} />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="More actions" title="More actions" />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => openCreateIssue({ cloneFromIssueId: issue._id })}>
            <Copy /> Duplicate...
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("move")}>
            <MoveRight /> Move to team...
          </DropdownMenuItem>
          {issue.isArchived ? (
            <DropdownMenuItem
              onClick={() => run(() => unarchiveIssue({ issueId: issue._id }), "Issue restored", "Failed to unarchive issue")}
            >
              <ArchiveRestore /> Unarchive
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onClick={() => run(() => archiveIssue({ issueId: issue._id }), "Issue archived", "Failed to archive issue")}
            >
              <Archive /> Archive
            </DropdownMenuItem>
          )}
          {canDelete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setDialog("delete")}>
                <Trash2 /> Delete...
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <MoveIssuesDialog
        open={dialog === "move"}
        onOpenChange={(open) => !open && setDialog(null)}
        issueIds={[issue._id]}
        excludeTeamId={issue.teamId}
      />
      <Dialog open={dialog === "delete"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete issue {issue.identifier}?</DialogTitle>
            <DialogDescription>
              This action cannot be undone. All comments, attachments, and activity will be permanently deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                // Leave first: what is on screen reads an issue that is about to stop existing.
                onLeave();
                void run(() => deleteIssue({ issueId: issue._id }), "Issue deleted", "Failed to delete issue");
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function copyIssueLink(slug: string, identifier: string) {
  navigator.clipboard.writeText(`${window.location.origin}/${slug}/issue/${identifier}`).then(
    () => toast.success(`Copied link for ${identifier}`),
    () => toast.error("Could not copy the link"),
  );
}

export function IssueProblem({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <AlertCircle className="size-6 text-muted-foreground" />
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      {children}
    </div>
  );
}

/** Convex throws while rendering when an issue is gone or off limits; this says so instead of losing the whole page. */
export class IssueErrorBoundary extends React.Component<
  { children: React.ReactNode; action?: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    const isAccessDenied = /Access denied|not a member/.test(this.state.error.message);
    return (
      <IssueProblem
        title={isAccessDenied ? "Access denied" : "Issue not found"}
        description={
          isAccessDenied
            ? "You don't have access to this issue. Ask a workspace admin for an invitation."
            : "This issue doesn't exist, or you don't have permission to view it."
        }
      >
        {this.props.action}
      </IssueProblem>
    );
  }
}
