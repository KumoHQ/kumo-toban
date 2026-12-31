"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { ChevronDown, ChevronUp, Link2 } from "lucide-react";

import { useRouter } from "next/navigation";
import { use } from "react";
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
  IssueProblem,
  IssueTitle,
} from "@/components/issues/issue-detail";
import { IssueFields } from "@/components/issues/issue-fields";
import { IssueRelations } from "@/components/issues/issue-relations";
import { IssueTestRuns } from "@/components/issues/issue-test-runs";
import { IssueSections } from "@/components/issues/section-heading";
import { SubtaskList } from "@/components/issues/subtask-list";
import type { IssueDetail } from "@/components/issues/use-update-issue";
import { COLUMNS, DETAILS, MAIN } from "@/components/detail-page";
import { neighbours, useKeyboardNavigation } from "@/components/keyboard-navigation-context";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { useMarkIssueRead } from "@/hooks/use-mark-issue-read";

function parseIdentifier(identifier: string): string | null {
  const decoded = decodeURIComponent(identifier).toUpperCase();
  return /^[A-Z][A-Z0-9]*-\d+$/.test(decoded) ? decoded : null;
}

function PageSkeleton() {
  return (
    <div className="flex min-h-svh flex-col" aria-busy="true" aria-label="Loading the issue">
      <div className="h-[52px] shrink-0 border-b" />
      <div className={COLUMNS}>
        <div className={`${MAIN} flex flex-col gap-5 pt-6 [grid-area:head]`}>
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-[94px] w-full rounded-lg" />
        </div>
        <div className={`${MAIN} pt-6 [grid-area:body]`}>
          <Skeleton className="h-40 w-full" />
        </div>
        <div className={DETAILS}>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

function IssuePage({ params }: { params: Promise<{ workspaceSlug: string; identifier: string }> }) {
  const { identifier } = use(params);
  const { workspaceId } = useWorkspace();
  const parsed = parseIdentifier(identifier);
  const found = useQuery(api.issues.getByIdentifier, parsed ? { workspaceId, identifier: parsed } : "skip");
  const issue = useQuery(api.issues.getById, found ? { issueId: found._id } : "skip");

  if (!parsed) {
    return (
      <div className="flex h-svh">
        <IssueProblem
          title="Invalid issue identifier"
          description={`"${decodeURIComponent(identifier)}" is not an issue identifier. They look like TEAM-123.`}
        >
          <GoBack />
        </IssueProblem>
      </div>
    );
  }
  if (!issue) return <PageSkeleton />;
  // Keyed, so nothing typed into one issue is carried to the next.
  return <IssueView key={issue._id} issue={issue} />;
}

function IssueView({ issue }: { issue: IssueDetail }) {
  const router = useRouter();
  const { workspaceId, slug } = useWorkspace();
  const { lastOrder } = useKeyboardNavigation();
  const team = useQuery(api.teams.list, { workspaceId })?.find((t) => t._id === issue.teamId);
  const place = neighbours(lastOrder, issue._id);
  useMarkIssueRead(issue._id);
  const teamHref = `/${slug}/team/${issue.teamId}/issues`;

  const open = (to: { identifier: string; slug?: string }) => router.push(`/${to.slug ?? slug}/issue/${to.identifier}` as any);

  return (
    <div className="flex min-h-svh flex-col">
      <header className="sticky top-0 z-20 flex h-[52px] shrink-0 items-center gap-2 border-b bg-background px-5">
        <SidebarTrigger className="-ml-1 shrink-0" />
        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            {team && (
              <BreadcrumbItem className="min-w-0 max-sm:hidden">
                <BreadcrumbLink href={teamHref} className="truncate">
                  {team.name}
                </BreadcrumbLink>
                <BreadcrumbSeparator />
              </BreadcrumbItem>
            )}
            <BreadcrumbItem>
              <BreadcrumbPage className="font-medium whitespace-nowrap tabular-nums">{issue.identifier}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        {issue.isArchived && (
          <Badge variant="outline" className="text-xs text-muted-foreground">
            Archived
          </Badge>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {place && (
            <div className="flex items-center gap-0.5 max-sm:hidden">
              <span className="mr-1 text-[13px] text-muted-foreground tabular-nums">
                {place.index + 1} of {place.count}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Previous issue"
                title="Previous issue"
                disabled={!place.previous}
                onClick={() => place.previous && open(place.previous)}
              >
                <ChevronUp />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Next issue"
                title="Next issue"
                disabled={!place.next}
                onClick={() => place.next && open(place.next)}
              >
                <ChevronDown />
              </Button>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Copy link"
            title="Copy link"
            onClick={() => copyIssueLink(slug, issue.identifier)}
          >
            <Link2 />
          </Button>
          <IssueMenu issue={issue} onLeave={() => router.push(teamHref as any)} />
          <HandOnButton issue={issue} className="ml-1.5" />
        </div>
      </header>

      <div className={COLUMNS}>
        <div className={`${MAIN} flex flex-col gap-5 pt-6 [grid-area:head]`}>
          <IssueTitle issue={issue} className="text-2xl leading-[31px]" />
          <HandoffStrip issue={issue} />
        </div>

        <div className={DETAILS}>
          <IssueFields issue={issue} />
          <hr className="max-lg:hidden" />
          <IssueSections>
            <IssueTestRuns issueId={issue._id} />
            <IssueRelations issueId={issue._id} onOpenIssue={open} />
          </IssueSections>
        </div>

        <div className={`${MAIN} flex flex-col gap-6 pt-5 pb-10 [grid-area:body]`}>
          <IssueDescription issue={issue} />
          <IssueSections>
            <IssueChecklists issueId={issue._id} />
            <SubtaskList issueId={issue._id} teamId={issue.teamId} canCreate={!issue.parentIssueId} onOpenIssue={open} />
            <IssueAttachments issueId={issue._id} />
          </IssueSections>
          <IssueActivity issue={issue} composer={<IssueComposer issue={issue} />} />
        </div>
      </div>
    </div>
  );
}

function GoBack() {
  const router = useRouter();
  return (
    <Button variant="outline" onClick={() => router.back()}>
      Go back
    </Button>
  );
}

export default function FullPageIssuePage(props: { params: Promise<{ workspaceSlug: string; identifier: string }> }) {
  return (
    <IssueErrorBoundary action={<GoBack />}>
      <IssuePage {...props} />
    </IssueErrorBoundary>
  );
}
