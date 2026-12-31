"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { ChevronDown, ChevronUp, Link2, Maximize2, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { neighbours, useKeyboardNavigation } from "@/components/keyboard-navigation-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { isOverlayOpen } from "@/hooks/use-keyboard-shortcuts";
import { useMarkIssueRead } from "@/hooks/use-mark-issue-read";
import { updateQuery } from "@/lib/query-string";
import { HandoffStrip, HandOnButton } from "@/components/issues/handoff-strip";
import { IssueAttachments } from "@/components/issues/issue-attachments";
import { IssueChecklists } from "@/components/issues/issue-checklists";
import {
  copyIssueLink,
  IssueActivity,
  IssueComposer,
  IssueDescription,
  IssueErrorBoundary,
  IssueMenu,
  IssueTitle,
} from "@/components/issues/issue-detail";
import { IssueFields } from "@/components/issues/issue-fields";
import { IssueRelations } from "@/components/issues/issue-relations";
import { IssueTestRuns } from "@/components/issues/issue-test-runs";
import { IssueWorkspace } from "@/components/issues/issue-workspace";
import { IssueSections } from "@/components/issues/section-heading";
import { SubtaskList } from "@/components/issues/subtask-list";
import type { IssueDetail } from "@/components/issues/use-update-issue";

/**
 * The open issue (`?issue=<id>`), beside the list so the list stays in view.
 * Where there is no room for both it slides over the page instead.
 */
export function IssueDetailPanel() {
  const searchParams = useSearchParams();
  const issueId = searchParams.get("issue");
  const isOpen = !!issueId;
  const panelRef = React.useRef<HTMLElement>(null);
  const scrimRef = React.useRef<HTMLDivElement>(null);

  const show = (id: string | null) => updateQuery({ issue: id });

  const closeRef = React.useRef(() => {});
  closeRef.current = () => show(null);

  // Focus goes into the panel, and back to where it was.
  React.useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });

    // Over the page it is the only thing to use: Tab would reach controls it hides. Beside it (xl) both are.
    const behind = [...(panelRef.current?.parentElement?.children ?? [])].filter((el) => el !== panelRef.current && el !== scrimRef.current);
    const isBeside = window.matchMedia("(min-width: 80rem)");
    const setBehind = () => behind.forEach((el) => el.toggleAttribute("inert", !isBeside.matches));
    setBehind();
    isBeside.addEventListener("change", setBehind);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (target.isContentEditable || target.closest("input, textarea, select")) return;
      if (isOverlayOpen()) return;
      closeRef.current();
    }
    // Capture: a menu closes itself on the same key press, so look before it does.
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      isBeside.removeEventListener("change", setBehind);
      behind.forEach((el) => el.removeAttribute("inert"));
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [isOpen]);

  if (!issueId) return null;

  return (
    <>
      <div ref={scrimRef} aria-hidden onClick={() => show(null)} className="fixed inset-0 z-30 bg-(--scrim) xl:hidden" />
      <aside
        ref={panelRef}
        tabIndex={-1}
        aria-label="Issue"
        className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[560px] flex-col bg-background shadow-overlay outline-none sm:border-l xl:sticky xl:top-0 xl:z-auto xl:h-svh xl:w-[clamp(480px,39vw,560px)] xl:shrink-0 xl:shadow-none"
      >
        <IssueErrorBoundary
          key={issueId}
          action={
            <Button variant="outline" onClick={() => show(null)}>
              Close
            </Button>
          }
        >
          <LoadedPanel issueId={issueId as Id<"issues">} show={show} />
        </IssueErrorBoundary>
      </aside>
    </>
  );
}

type PanelProps = { issueId: Id<"issues">; show: (id: string | null) => void };

function LoadedPanel(props: PanelProps) {
  const issue = useQuery(api.issues.getById, { issueId: props.issueId });
  useMarkIssueRead(issue?._id);
  const loading = <PanelContent {...props} />;
  if (!issue) return loading;
  return (
    <IssueWorkspace workspaceId={issue.workspaceId} fallback={loading}>
      <PanelContent {...props} issue={issue} />
    </IssueWorkspace>
  );
}

/** Without an `issue` it shows the shape of one. */
function PanelContent({ issueId, show, issue }: PanelProps & { issue?: IssueDetail }) {
  const { slug } = useWorkspace();
  const { order } = useKeyboardNavigation();
  const place = neighbours(order, issueId);
  const close = () => show(null);

  return (
    <>
      <header className="flex h-[52px] shrink-0 items-center gap-0.5 border-b pr-3 pl-5">
        <span className="text-[13px] text-muted-foreground tabular-nums">{issue?.identifier}</span>
        {issue?.isArchived && (
          <Badge variant="outline" className="ml-2 text-xs text-muted-foreground">
            Archived
          </Badge>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          {place && (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Previous issue"
                title="Previous issue (K)"
                disabled={!place.previous}
                onClick={() => place.previous && show(place.previous._id)}
              >
                <ChevronUp />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Next issue"
                title="Next issue (J)"
                disabled={!place.next}
                onClick={() => place.next && show(place.next._id)}
              >
                <ChevronDown />
              </Button>
            </>
          )}
          {issue && (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Copy link"
                title="Copy link"
                onClick={() => copyIssueLink(slug, issue.identifier)}
              >
                <Link2 />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                nativeButton={false}
                aria-label="Open full page"
                title="Open full page"
                render={<Link href={`/${slug}/issue/${issue.identifier}` as any} />}
              >
                <Maximize2 className="size-3.5" />
              </Button>
              <IssueMenu issue={issue} onLeave={close} />
            </>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Close" title="Close (X)" onClick={close}>
            <X />
          </Button>
        </div>
      </header>

      {issue ? (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5">
            <IssueTitle issue={issue} className="text-lg leading-6" />
            <HandoffStrip issue={issue} />
            <IssueFields issue={issue} compact />
            <hr />
            <IssueDescription issue={issue} />
            <IssueSections>
              <IssueChecklists issueId={issue._id} />
              <SubtaskList
                issueId={issue._id}
                teamId={issue.teamId}
                canCreate={!issue.parentIssueId}
                onOpenIssue={(i) => show(i._id)}
              />
              <IssueAttachments issueId={issue._id} />
              <IssueTestRuns issueId={issue._id} />
              <IssueRelations issueId={issue._id} onOpenIssue={(i) => show(i._id)} />
            </IssueSections>
            <IssueActivity issue={issue} />
          </div>
          {/* While a comment is being written it takes the whole line. */}
          <footer className="group/footer flex shrink-0 items-end gap-2 border-t px-5 py-3 [&>:first-child]:flex-1">
            <IssueComposer issue={issue} compact />
            <HandOnButton issue={issue} className="group-has-data-open/footer:hidden" />
          </footer>
        </>
      ) : (
        <div className="flex flex-col gap-5 p-5" aria-busy="true" aria-label="Loading the issue">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-[94px] w-full rounded-lg" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}
    </>
  );
}
