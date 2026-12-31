"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Archive, ArchiveRestore, Layers, Link2, MoreHorizontal, Pencil } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { COLUMNS, DetailHeader, DETAILS, MAIN } from "@/components/detail-page";
import { issueRows } from "@/components/issues/issue-rows";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { ClientUpdates } from "@/components/projects/client-updates";
import { boardTeams } from "@/components/projects/project-board";
import { ProjectDetails } from "@/components/projects/project-details";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { ProjectIssues } from "@/components/projects/project-issues";
import { ProjectOverview } from "@/components/projects/project-overview";
import { ProjectUpdates, UpdateCard, WriteUpdateDialog } from "@/components/projects/project-updates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { peopleById } from "@/lib/crew";
import { getErrorMessage, isPlatformStaff } from "@/lib/utils";

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "issues", label: "Issues" },
  { value: "updates", label: "Updates" },
] as const;

export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const projectId = React.use(params).projectId as Id<"projects">;
  const { workspaceId, slug, role } = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const { searchParams, selectedIssueId, openIssue } = useIssueParams();
  const tab = TABS.find((t) => t.value === searchParams.get("tab"))?.value ?? "overview";

  const project = useQuery(api.projects.getById, { projectId });
  const updates = useQuery(api.projectUpdates.list, { projectId });
  const issues = useQuery(api.issues.list, { workspaceId, projectId });
  const members = useQuery(api.members.list, { workspaceId });
  const labels = useQuery(api.labels.list, { workspaceId });
  const me = useQuery(api.auth.getCurrentUser);
  const archive = useMutation(api.projects.archive);
  const unarchive = useMutation(api.projects.unarchive);
  const [writing, setWriting] = React.useState(false);
  const [editing, setEditing] = React.useState(false);

  if (project === undefined) return <PageSkeleton />;
  if (project === null) {
    return (
      <div className="flex min-h-svh flex-1 items-center justify-center">
        <EmptyState
          icon={Layers}
          title="Project not found"
          description="It was deleted, or it is private and you are not on it."
          action={
            <Button size="sm" variant="outline" render={<Link href={`/${slug}/projects` as any} />}>
              All projects
            </Button>
          }
        />
      </div>
    );
  }

  const isAdmin = role === "admin" || role === "owner";
  const canWrite = role !== "viewer";
  const canEdit = isAdmin || (canWrite && !!me && project.leadId === me._id);
  const isStaff = isPlatformStaff(me);
  const rows = issues && issueRows(issues, peopleById(members), labels);
  const latest = updates?.[0];
  const archived = project.isArchived && (
    <Badge variant="outline" className="text-muted-foreground">
      Archived
    </Badge>
  );

  /** The filters stay, so going to another tab and back loses nothing. */
  function tabHref(value: string) {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("tab");
    if (value !== "overview") next.set("tab", value);
    return next.size ? `${pathname}?${next}` : pathname;
  }

  async function setArchived(isArchived: boolean) {
    try {
      await (isArchived ? archive : unarchive)({ projectId });
      if (!isArchived) return;
      // It is in no list from here on, so this is the way back.
      toast.success("Project archived", { action: { label: "Undo", onClick: () => setArchived(false) } });
      router.push(`/${slug}/projects` as any);
    } catch (error) {
      toast.error(getErrorMessage(error, isArchived ? "Failed to archive the project" : "Failed to unarchive the project"));
    }
  }

  return (
    <div className="flex min-h-svh min-w-0 flex-1 flex-col md:[--page-header:52px]">
      <DetailHeader
        parent={{ label: "Projects", href: `/${slug}/projects` }}
        name={project.name}
        note={archived}
        tabs={<Segmented label="Project" value={tab} options={TABS} hrefFor={(value) => tabHref(value)} />}
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Copy link"
          title="Copy link"
          onClick={() =>
            navigator.clipboard.writeText(`${window.location.origin}${pathname}`).then(
              () => toast.success("Copied link"),
              () => toast.error("Could not copy the link"),
            )
          }
        >
          <Link2 />
        </Button>
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Project actions" title="Project actions" />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => setEditing(true)}>
                <Pencil />
                Edit project…
              </DropdownMenuItem>
              {isAdmin && (
                <DropdownMenuItem onClick={() => setArchived(!project.isArchived)}>
                  {project.isArchived ? <ArchiveRestore /> : <Archive />}
                  {project.isArchived ? "Unarchive project" : "Archive project"}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {canWrite && (
          <Button size="sm" className="ml-1.5" onClick={() => setWriting(true)}>
            Write update
          </Button>
        )}
      </DetailHeader>

      {tab === "overview" ? (
        <div className={COLUMNS}>
          <div className={`${MAIN} flex flex-col gap-5 pt-6 [grid-area:head]`}>
            <div>
              {/* The page header has no room for it below lg. */}
              {archived && <p className="mb-1 lg:hidden">{archived}</p>}
              <h1 className="text-2xl leading-[31px] font-semibold text-balance">{project.name}</h1>
              {project.description && <p className="mt-1.5 text-sm whitespace-pre-line text-muted-foreground">{project.description}</p>}
            </div>
            {latest && (
              <UpdateCard update={latest}>
                <Button variant="ghost" size="sm" className="font-normal" render={<Link href={tabHref("updates") as any} />}>
                  All updates
                </Button>
              </UpdateCard>
            )}
          </div>
          <div className={DETAILS}>
            <ProjectDetails project={project} teams={boardTeams(rows ?? []).map((t) => t.teamName)} canEdit={canEdit} />
          </div>
          <div className={`${MAIN} flex flex-col gap-6 pt-6 pb-10 [grid-area:body]`}>
            <ProjectOverview
              project={project}
              issues={rows}
              // Without the filters: what is listed here has to be there too.
              issuesHref={(milestoneId) => `${pathname}?${new URLSearchParams({ tab: "issues", ...(milestoneId && { milestoneId }) })}`}
              canEdit={canWrite}
              selectedIssueId={selectedIssueId}
              onIssueClick={openIssue}
            />
          </div>
        </div>
      ) : (
        <>
          <h1 className="sr-only">{project.name}</h1>
          {tab === "issues" ? (
            <ProjectIssues project={project} issues={issues} rows={rows} />
          ) : (
            <div className={`${MAIN} flex flex-col gap-8 py-6`}>
              <ProjectUpdates updates={updates} me={canWrite ? me?._id : undefined} isAdmin={isAdmin} />
              {isStaff && <ClientUpdates projectId={projectId} workspaceId={workspaceId} />}
            </div>
          )}
        </>
      )}

      <WriteUpdateDialog projectId={projectId} open={writing} onOpenChange={setWriting} />
      <ProjectDialog project={project} open={editing} onOpenChange={setEditing} />
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex min-h-svh flex-1 flex-col" aria-busy="true" aria-label="Loading the project">
      <div className="h-[52px] shrink-0 border-b" />
      <div className={COLUMNS}>
        <div className={`${MAIN} flex flex-col gap-5 pt-6 [grid-area:head]`}>
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-28 w-full rounded-[10px]" />
        </div>
        <div className={`${MAIN} pt-6 [grid-area:body]`}>
          <Skeleton className="h-52 w-full" />
        </div>
        <div className={DETAILS}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
