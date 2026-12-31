"use client";

import * as React from "react";
import { use } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, Save, Users, Globe } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { useWorkspace } from "@/components/workspace-provider";
import { useCreateIssue } from "@/components/create-issue-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { IssueList, type SavedGroupBy } from "@/components/issues/issue-list";
import {
  ActiveFilters,
  IssueFilters,
  type FilterState,
  type SortBy,
} from "@/components/issues/issue-filters";
import { EMPTY_ISSUE_FILTERS, applyIssueFilters } from "@/components/issues/issue-filter-utils";
import { issueRows, sortIssueRows, statesOf } from "@/components/issues/issue-rows";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { peopleById } from "@/lib/crew";
import { CreateViewDialog } from "@/components/views/create-view-dialog";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import type { Priority } from "@/components/issues/priority-icon";

export default function ViewPage({
  params,
}: {
  params: Promise<{ viewId: string; workspaceSlug: string }>;
}) {
  const { viewId } = use(params);
  const { workspaceId, slug } = useWorkspace();
  const { openCreateIssue } = useCreateIssue();
  const router = useRouter();
  const { selectedIssueId, openIssue } = useIssueParams();

  // Fetch the view
  const view = useQuery(api.views.getById, {
    viewId: viewId as Id<"views">,
  });

  // Mutations
  const updateView = useMutation(api.views.update);
  const removeView = useMutation(api.views.remove);

  // Local state for filters/groupBy/sortBy — initialized from view
  const [filters, setFilters] = React.useState<FilterState>(EMPTY_ISSUE_FILTERS);
  const [groupBy, setGroupBy] = React.useState<SavedGroupBy>("status");
  const [sortBy, setSortBy] = React.useState<SortBy>("priority");
  const [initialized, setInitialized] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [editDialogOpen, setEditDialogOpen] = React.useState(false);
  const [showArchived, setShowArchived] = React.useState(false);
  const [search, setSearch] = React.useState("");

  // Sync local state when view data loads
  React.useEffect(() => {
    if (view && !initialized) {
      setFilters({
        status: view.filters.status,
        priority: view.filters.priority as Priority[],
        assigneeId: view.filters.assigneeId,
        labelId: view.filters.labelId,
        type: (view.filters as any).type ?? [],
        dueDate: (view.filters as any).dueDate ?? [],
        milestoneId: (view.filters as any).milestoneId ?? [],
        projectId: view.filters.projectId ?? [],
        mentionedId: view.filters.mentionedId ?? [],
      });
      setGroupBy(view.groupBy);
      setSortBy(view.sortBy);
      setInitialized(true);
    }
  }, [view, initialized]);

  // Fetch issues — pass teamId if view is team-scoped
  const issues = useQuery(
    api.issues.list,
    view
      ? {
          workspaceId,
          ...(view.teamId ? { teamId: view.teamId as Id<"teams"> } : {}),
          includeArchived: showArchived || undefined,
        }
      : "skip"
  );

  // Fetch workflow states — only for team-scoped views
  const workflowStates = useQuery(
    api.workflows.listByTeam,
    view?.teamId ? { teamId: view.teamId as Id<"teams"> } : "skip"
  );

  // Fetch members and labels
  const members = useQuery(api.members.list, { workspaceId });
  const labels = useQuery(api.labels.list, { workspaceId });
  const projects = useQuery(api.projects.list, { workspaceId });
  const workspaceMilestones = useQuery(
    api.projects.listWorkspaceMilestones,
    { workspaceId },
  );

  // Check if local state differs from saved view
  const hasChanges = React.useMemo(() => {
    if (!view || !initialized) return false;

    const filtersChanged =
      JSON.stringify({
        status: filters.status,
        priority: filters.priority,
        assigneeId: filters.assigneeId,
        labelId: filters.labelId,
        type: filters.type,
        dueDate: filters.dueDate,
        milestoneId: filters.milestoneId,
        projectId: filters.projectId,
        mentionedId: filters.mentionedId,
      }) !==
      JSON.stringify({
        status: view.filters.status,
        priority: view.filters.priority,
        assigneeId: view.filters.assigneeId,
        labelId: view.filters.labelId,
        type: (view.filters as any).type ?? [],
        dueDate: (view.filters as any).dueDate ?? [],
        milestoneId: (view.filters as any).milestoneId ?? [],
        projectId: view.filters.projectId ?? [],
        mentionedId: view.filters.mentionedId ?? [],
      });

    return filtersChanged || groupBy !== view.groupBy || sortBy !== view.sortBy;
  }, [view, filters, groupBy, sortBy, initialized]);

  const rows = React.useMemo(
    () =>
      issues &&
      sortIssueRows(issueRows(applyIssueFilters(issues, filters, search), peopleById(members), labels), sortBy),
    [issues, filters, search, members, labels, sortBy],
  );

  async function handleSaveChanges() {
    if (!view) return;
    setIsSaving(true);
    try {
      await updateView({
        viewId: view._id,
        filters: {
          status: filters.status,
          priority: filters.priority,
          assigneeId: filters.assigneeId,
          labelId: filters.labelId,
          type: filters.type,
          dueDate: filters.dueDate,
          milestoneId: filters.milestoneId,
          projectId: filters.projectId,
          mentionedId: filters.mentionedId,
        },
        groupBy,
        sortBy,
      });
      toast.success("View updated");
      setInitialized(false);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!view) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete the view "${view.name}"?`
    );
    if (!confirmed) return;

    await removeView({ viewId: view._id });
    router.push(`/${slug}/my-issues`);
  }

  const filterProps = {
    filters,
    onFiltersChange: setFilters,
    workflowStates: workflowStates ?? statesOf(issues ?? []),
    members,
    labels,
    milestones: workspaceMilestones,
    projects,
  };
  const createIssue = (status?: string) => openCreateIssue({ teamId: view?.teamId, status });

  // Loading state
  if (view === undefined) {
    return (
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-3 border-b px-5 py-3">
          <Skeleton className="h-6 w-48" />
        </div>
        <div className="flex flex-col gap-1 p-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </div>
    );
  }

  // View not found
  if (view === null) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <div className="text-center">
          <h2 className="text-lg font-semibold">View not found</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            This view may have been deleted or you don&apos;t have access.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => router.push(`/${slug}/my-issues`)}
          >
            Go to My Issues
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      {/* Header */}
      <PageHeader
        title={view.name}
        breadcrumbs={[{ label: "Views" }, { label: view.name }]}
        actions={
          <>
            <IssueFilters
              {...filterProps}
              search={search}
              onSearchChange={setSearch}
              groupBy={groupBy}
              onGroupByChange={(v) => setGroupBy(v as SavedGroupBy)}
              sortBy={sortBy}
              onSortByChange={setSortBy}
              showArchived={showArchived}
              onShowArchivedChange={setShowArchived}
            />
            {/* Team badge */}
            {view.team && (
              <Badge variant="secondary" className="gap-1">
                <Users className="size-3" />
                {view.team.name}
              </Badge>
            )}

            {/* Shared badge */}
            {view.isShared && (
              <Badge variant="outline" className="gap-1">
                <Globe className="size-3" />
                Shared
              </Badge>
            )}

            {/* Edit button */}
            {view.isOwner && (
              <Button variant="ghost" size="icon-sm" title="Edit view" aria-label="Edit view" onClick={() => setEditDialogOpen(true)}>
                <Pencil className="size-4" />
              </Button>
            )}

            {/* Delete button */}
            {view.isOwner && (
              <Button
                variant="ghost"
                size="icon-sm"
                title="Delete view"
                aria-label="Delete view"
                onClick={handleDelete}
              >
                <Trash2 className="size-4" />
              </Button>
            )}

            {/* Save changes button */}
            {hasChanges && view.isOwner && (
              <Button
                size="sm"
                onClick={handleSaveChanges}
                disabled={isSaving}
              >
                <Save className="size-4" />
                {isSaving ? "Saving..." : "Save changes"}
              </Button>
            )}
          </>
        }
      />

      <ActiveFilters {...filterProps} />

      <IssueList
        showTeam
        issues={rows}
        workflowStates={workflowStates}
        groupBy={groupBy}
        selectedIssueId={selectedIssueId}
        onIssueClick={openIssue}
        onCreateIssue={createIssue}
        isLoading={issues === undefined}
      />

      {/* Edit view dialog */}
      {view.isOwner && (
        <CreateViewDialog
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
          editView={{
            _id: view._id,
            name: view.name,
            description: view.description,
            color: view.color,
            teamId: view.teamId as string | undefined,
            filters: view.filters,
            groupBy: view.groupBy,
            sortBy: view.sortBy,
            isShared: view.isShared,
          }}
        />
      )}
    </div>
  );
}
