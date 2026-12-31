"use client";

import * as React from "react";
import { use } from "react";
import { useQuery } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { Plus } from "lucide-react";

import { useCreateIssue } from "@/components/create-issue-context";
import { CycleStrip } from "@/components/cycles/cycle-strip";
import { isInTab, type IssueTab, type WorkflowState } from "@/components/issues/issue-ads";
import { IssueBoard } from "@/components/issues/issue-board";
import { applyIssueFilters } from "@/components/issues/issue-filter-utils";
import { ActiveFilters, IssueFilters } from "@/components/issues/issue-filters";
import { issueRows, withSubIssueCounts } from "@/components/issues/issue-rows";
import { ListBoardSwitch } from "@/components/issues/list-board-switch";
import { NoIssuesYet } from "@/components/issues/no-issues-yet";
import { EmptyTab, IssueTabSwitch } from "@/components/issues/issue-tab-switch";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { useMoveCard } from "@/components/issues/use-move-card";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/workspace-provider";
import { peopleById } from "@/lib/crew";

/** Active keeps the Done column, to drop finished cards in. */
function isOnBoard(state: Pick<WorkflowState, "type" | "role">, tab: IssueTab) {
  return isInTab(state, tab, ["done"]);
}

export default function TeamBoardPage({
  params,
}: {
  params: Promise<{ teamId: string; workspaceSlug: string }>;
}) {
  const { teamId: teamParam, workspaceSlug } = use(params);
  const teamId = teamParam as Id<"teams">;
  const { workspaceId } = useWorkspace();
  const { openCreateIssue } = useCreateIssue();
  const { searchParams, updateParams, filters, tab, setTab, search, orderBy, selectedIssueId, openIssue } = useIssueParams();

  const issues = useQuery(api.issues.list, { workspaceId, teamId });
  const team = useQuery(api.teams.list, { workspaceId })?.find((t) => t._id === teamId);
  const workflowStates = useQuery(api.workflows.listByTeam, { teamId });
  const members = useQuery(api.members.list, { workspaceId });
  const labels = useQuery(api.labels.list, { workspaceId });
  const projects = useQuery(api.projects.list, { workspaceId });
  const milestones = useQuery(api.projects.listWorkspaceMilestones, { workspaceId });

  const moveCard = useMoveCard();

  const matching = React.useMemo(() => {
    if (!issues) return undefined;
    const shown = new Set<string>(applyIssueFilters(issues, filters, search).map((i) => i._id));
    return withSubIssueCounts(issueRows(issues, peopleById(members), labels)).filter((card) => shown.has(card._id));
  }, [issues, members, labels, search, filters]);
  const columns = React.useMemo(() => workflowStates?.filter((s) => isOnBoard(s, tab)), [workflowStates, tab]);
  const cards = React.useMemo(
    () => matching?.filter((i) => isOnBoard({ type: i.statusType, role: i.statusRole }, tab)),
    [matching, tab],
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
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <PageHeader
        title={team?.name ?? "Board"}
        beside={<IssueTabSwitch value={tab} onChange={setTab} />}
        actions={
          <>
            <IssueFilters
              {...filterProps}
              search={search}
              onSearchChange={(q) => updateParams({ q: q || null })}
              orderBy={orderBy}
              onOrderByChange={(order) => updateParams({ order: order === "manual" ? null : order })}
            />
            <ListBoardSwitch
              value="board"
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
      <ActiveFilters {...filterProps} />

      {team && workflowStates && issues?.length === 0 ? (
        <NoIssuesYet team={team} workflowStates={workflowStates} onCreateIssue={() => createIssue()} />
      ) : matching?.length && cards?.length === 0 ? (
        <EmptyTab tab={tab} count={matching.length} onShowAll={() => setTab("all")} />
      ) : (
        <IssueBoard
          issues={cards}
          workflowStates={columns}
          {...moveCard}
          orderBy={orderBy}
          selectedIssueId={selectedIssueId}
          onIssueClick={openIssue}
          onCreateIssue={createIssue}
          isLoading={issues === undefined || workflowStates === undefined}
          workspaceSlug={workspaceSlug}
        />
      )}
    </div>
  );
}
