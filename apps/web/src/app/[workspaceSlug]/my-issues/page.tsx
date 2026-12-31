"use client";

import * as React from "react";
import { useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { Plus } from "lucide-react";

import { useCreateIssue } from "@/components/create-issue-context";
import { BulkActionBar } from "@/components/issues/bulk-action-bar";
import { applyIssueFilters } from "@/components/issues/issue-filter-utils";
import { ActiveFilters, IssueFilters } from "@/components/issues/issue-filters";
import { IssueList } from "@/components/issues/issue-list";
import { issueRows, sortIssueRows, statesOf } from "@/components/issues/issue-rows";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { useIssueSelection } from "@/components/issues/use-issue-selection";
import { WeekStrip } from "@/components/issues/week-strip";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/workspace-provider";
import { peopleById } from "@/lib/crew";

export default function MyIssuesPage() {
  const { workspaceId } = useWorkspace();
  const { openCreateIssue } = useCreateIssue();
  const { updateParams, filters, search, groupBy, sortBy, showArchived, selectedIssueId, openIssue } =
    useIssueParams("turn");
  const selection = useIssueSelection();

  const currentUser = useQuery(api.auth.getCurrentUser);
  const issues = useQuery(
    api.issues.list,
    currentUser ? { workspaceId, assignedUserId: currentUser._id, includeArchived: showArchived || undefined } : "skip",
  );
  const members = useQuery(api.members.list, { workspaceId });
  const labels = useQuery(api.labels.list, { workspaceId });
  const projects = useQuery(api.projects.list, { workspaceId });
  const milestones = useQuery(api.projects.listWorkspaceMilestones, { workspaceId });
  const cycles = useQuery(api.cycles.list, { workspaceId });

  const rows = React.useMemo(
    () =>
      issues &&
      sortIssueRows(issueRows(applyIssueFilters(issues, filters, search), peopleById(members), labels), sortBy),
    [issues, filters, search, members, labels, sortBy],
  );
  const statuses = statesOf(issues ?? []);

  const filterProps = {
    filters,
    onFiltersChange: updateParams,
    workflowStates: statuses,
    members,
    labels,
    milestones,
    projects,
  };
  const createIssue = (status?: string) => openCreateIssue({ status });

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="My issues"
        actions={
          <>
            <IssueFilters
              {...filterProps}
              search={search}
              onSearchChange={(q) => updateParams({ q: q || null })}
              groupBy={groupBy}
              onGroupByChange={(v) => updateParams({ groupBy: v })}
              availableGroupBy={["turn", "status", "priority", "none"]}
              sortBy={sortBy}
              onSortByChange={(v) => updateParams({ sortBy: v })}
              showArchived={showArchived}
              onShowArchivedChange={(show) => updateParams({ archived: show ? "true" : null })}
            />
            {/* The sidebar has this button where there is room for a sidebar. */}
            <Button size="icon-sm" className="md:hidden" aria-label="Create issue" onClick={() => createIssue()}>
              <Plus />
            </Button>
          </>
        }
      />
      <ActiveFilters {...filterProps} />
      {rows && cycles && <WeekStrip issues={rows} cycles={cycles} onIssueClick={openIssue} />}

      <IssueList
        // In "turn" order the identifier says the team; the row keeps its room for the crew.
        showTeam={groupBy !== "turn"}
        me={currentUser?._id}
        issues={rows}
        workflowStates={statuses}
        groupBy={groupBy}
        selectedIssueId={selectedIssueId}
        onIssueClick={openIssue}
        onCreateIssue={createIssue}
        isLoading={!issues || !cycles}
        selection={selection}
      />

      <BulkActionBar
        selectedIds={selection.selectedIds}
        selectedCount={selection.selectedCount}
        onDeselectAll={selection.deselectAll}
        workflowStates={statuses}
        members={members}
        cycles={cycles}
      />
    </div>
  );
}
