"use client";

import * as React from "react";
import { use } from "react";
import { useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { Plus, Save } from "lucide-react";

import { useCreateIssue } from "@/components/create-issue-context";
import { CycleStrip } from "@/components/cycles/cycle-strip";
import { BulkActionBar } from "@/components/issues/bulk-action-bar";
import { isInTab } from "@/components/issues/issue-ads";
import { applyIssueFilters } from "@/components/issues/issue-filter-utils";
import { ActiveFilters, IssueFilters } from "@/components/issues/issue-filters";
import { IssueList } from "@/components/issues/issue-list";
import { issueRows, sortIssueRows } from "@/components/issues/issue-rows";
import { ListBoardSwitch } from "@/components/issues/list-board-switch";
import { NoIssuesYet } from "@/components/issues/no-issues-yet";
import { EmptyTab, IssueTabSwitch } from "@/components/issues/issue-tab-switch";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { useIssueSelection } from "@/components/issues/use-issue-selection";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { CreateViewDialog } from "@/components/views/create-view-dialog";
import { useWorkspace } from "@/components/workspace-provider";
import { peopleById } from "@/lib/crew";

export default function TeamIssuesPage({
  params,
}: {
  params: Promise<{ teamId: string; workspaceSlug: string }>;
}) {
  const { teamId: teamParam, workspaceSlug } = use(params);
  const teamId = teamParam as Id<"teams">;
  const { workspaceId } = useWorkspace();
  const { openCreateIssue } = useCreateIssue();
  const {
    searchParams, updateParams, filters, tab, setTab, search, groupBy, sortBy, showArchived, selectedIssueId, openIssue,
  } = useIssueParams();
  const selection = useIssueSelection();
  const [saveViewOpen, setSaveViewOpen] = React.useState(false);

  const issues = useQuery(api.issues.list, { workspaceId, teamId, includeArchived: showArchived || undefined });
  const team = useQuery(api.teams.list, { workspaceId })?.find((t) => t._id === teamId);
  const workflowStates = useQuery(api.workflows.listByTeam, { teamId });
  const members = useQuery(api.members.list, { workspaceId });
  const labels = useQuery(api.labels.list, { workspaceId });
  const projects = useQuery(api.projects.list, { workspaceId });
  const milestones = useQuery(api.projects.listWorkspaceMilestones, { workspaceId });
  const cycles = useQuery(api.cycles.list, { workspaceId });

  const matching = React.useMemo(
    () =>
      issues &&
      sortIssueRows(issueRows(applyIssueFilters(issues, filters, search), peopleById(members), labels), sortBy),
    [issues, filters, search, members, labels, sortBy],
  );
  // Under status headings Active has the backlog and what is done at hand too, folded.
  const rows = matching?.filter((i) =>
    isInTab({ type: i.statusType, role: i.statusRole }, tab, groupBy === "status" ? ["backlog", "done"] : []),
  );

  const filterProps = {
    filters,
    onFiltersChange: updateParams,
    workflowStates,
    members,
    labels,
    milestones,
    projects,
  };
  const createIssue = (status?: string) => openCreateIssue({ teamId, status });

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title={team?.name ?? "Issues"}
        beside={<IssueTabSwitch value={tab} onChange={setTab} />}
        actions={
          <>
            <IssueFilters
              {...filterProps}
              search={search}
              onSearchChange={(q) => updateParams({ q: q || null })}
              groupBy={groupBy}
              onGroupByChange={(v) => updateParams({ groupBy: v })}
              sortBy={sortBy}
              onSortByChange={(v) => updateParams({ sortBy: v })}
              showArchived={showArchived}
              onShowArchivedChange={(show) => updateParams({ archived: show ? "true" : null })}
            />
            <ListBoardSwitch
              value="list"
              hrefFor={(view) => `/${workspaceSlug}/team/${teamId}/${view === "list" ? "issues" : "board"}?${searchParams}`}
            />
            {/* The sidebar has this button where there is room for a sidebar. */}
            <Button size="icon-sm" className="md:hidden" aria-label="Create issue" onClick={() => createIssue()}>
              <Plus />
            </Button>
          </>
        }
      />
      {!!issues?.length && <CycleStrip />}
      <ActiveFilters {...filterProps}>
        <Button variant="ghost" size="xs" onClick={() => setSaveViewOpen(true)}>
          <Save />
          Save as view
        </Button>
      </ActiveFilters>

      <CreateViewDialog
        open={saveViewOpen}
        onOpenChange={setSaveViewOpen}
        defaultFilters={filters}
        defaultTeamId={teamId}
        defaultGroupBy={groupBy}
        defaultSortBy={sortBy}
      />

      {team && workflowStates && issues?.length === 0 ? (
        <NoIssuesYet team={team} workflowStates={workflowStates} onCreateIssue={() => createIssue()} />
      ) : matching?.length && rows?.length === 0 ? (
        <EmptyTab tab={tab} count={matching.length} onShowAll={() => setTab("all")} />
      ) : (
        <IssueList
          issues={rows}
          workflowStates={workflowStates}
          groupBy={groupBy}
          tab={tab}
          selectedIssueId={selectedIssueId}
          onIssueClick={openIssue}
          onCreateIssue={createIssue}
          isLoading={issues === undefined}
          selection={selection}
        />
      )}

      <BulkActionBar
        selectedIds={selection.selectedIds}
        selectedCount={selection.selectedCount}
        onDeselectAll={selection.deselectAll}
        workflowStates={workflowStates}
        members={members}
        cycles={cycles}
      />
    </div>
  );
}
