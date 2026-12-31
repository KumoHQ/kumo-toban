"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { LayoutDashboard } from "lucide-react";
import * as React from "react";
import { DashboardBoard } from "@/components/dashboard/dashboard-board";
import { inListOrder, isInTab } from "@/components/issues/issue-ads";
import { applyIssueFilters } from "@/components/issues/issue-filter-utils";
import { ActiveFilters, type FilterState, IssueFilters } from "@/components/issues/issue-filters";
import { IssueList } from "@/components/issues/issue-list";
import { issueRows, sortIssueRows, statesOf } from "@/components/issues/issue-rows";
import { EmptyTab, IssueTabSwitch } from "@/components/issues/issue-tab-switch";
import { ListBoardSwitch } from "@/components/issues/list-board-switch";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { peopleById } from "@/lib/crew";
import { dashboardChoices, matchesDashboardIssue } from "@/lib/dashboard";
import { isPlatformStaff } from "@/lib/utils";

/** The issues of every workspace in one place, for the people who look after them all. */
export default function DashboardPage() {
  const me = useQuery(api.auth.getCurrentUser);
  if (me && !isPlatformStaff(me)) {
    return (
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title="Dashboard" />
        <div className="flex flex-1 items-center justify-center">
          <EmptyState
            icon={LayoutDashboard}
            title="You can't open the dashboard"
            description="It shows every workspace, for the people who look after them all."
          />
        </div>
      </div>
    );
  }
  return me ? <Dashboard /> : null;
}

function Dashboard() {
  const { searchParams, updateParams, filters: shared, tab, setTab, search, groupBy, sortBy, orderBy, selectedIssueId, openIssue } =
    useIssueParams("team", "updated");
  const view = searchParams.get("view") === "board" ? "board" : "list";
  const filters: FilterState = React.useMemo(
    () => ({ workspaceId: searchParams.getAll("workspaceId"), teamId: searchParams.getAll("teamId"), ...shared }),
    [searchParams, shared],
  );

  const issues = useQuery(api.issues.listAll);
  const everyone = useQuery(api.members.listAllMembers);
  const members = React.useMemo(
    () => everyone?.flatMap((m) => (m ? [{ userId: m._id, user: { ...m, name: m.name ?? m.email } }] : [])),
    [everyone],
  );
  const choices = React.useMemo(() => dashboardChoices(issues ?? []), [issues]);

  const matching = React.useMemo(() => {
    const found = issues && applyIssueFilters(issues, filters, "").filter((i) => matchesDashboardIssue(i, search));
    const teamNames = new Map(choices.teams.map((t) => [t._id, t.name]));
    return (
      found &&
      sortIssueRows(issueRows(found.map((i) => ({ ...i, teamName: teamNames.get(i.teamId) })), peopleById(members)), sortBy)
    );
  }, [issues, filters, search, choices, members, sortBy]);
  const rows = matching?.filter((i) =>
    isInTab({ type: i.statusType, role: i.statusRole }, tab, view === "list" && groupBy === "status" ? ["backlog", "done"] : []),
  );

  const filterProps = {
    filters,
    onFiltersChange: updateParams,
    workflowStates: inListOrder(statesOf(issues ?? [])),
    members,
    ...choices,
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <PageHeader
        title="Dashboard"
        beside={<IssueTabSwitch value={tab} onChange={setTab} />}
        actions={
          <>
            <IssueFilters
              {...filterProps}
              search={search}
              onSearchChange={(q) => updateParams({ q: q || null })}
              {...(view === "board"
                ? { orderBy, onOrderByChange: (order) => updateParams({ order: order === "manual" ? null : order }) }
                : {
                    groupBy,
                    onGroupByChange: (v) => updateParams({ groupBy: v }),
                    availableGroupBy: ["team", "holder", "status", "priority", "none"],
                    sortBy,
                    onSortByChange: (v) => updateParams({ sortBy: v }),
                  })}
            />
            <ListBoardSwitch value={view} onChange={(v) => updateParams({ view: v === "list" ? null : v })} />
          </>
        }
      />
      <ActiveFilters {...filterProps} />

      {issues?.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-16">
          <EmptyState icon={LayoutDashboard} title="No issues yet" description="Issues of every workspace show up here." />
        </div>
      ) : matching?.length && rows?.length === 0 ? (
        <EmptyTab tab={tab} count={matching.length} onShowAll={() => setTab("all")} />
      ) : view === "board" && rows?.length ? (
        <DashboardBoard
          issues={rows}
          teams={choices.teams}
          tab={tab}
          orderBy={orderBy}
          selectedIssueId={selectedIssueId}
          onIssueClick={openIssue}
        />
      ) : (
        <IssueList
          issues={rows}
          groupBy={groupBy}
          tab={tab}
          selectedIssueId={selectedIssueId}
          onIssueClick={openIssue}
          isLoading={!issues}
          showTeam={groupBy !== "team"}
        />
      )}
    </div>
  );
}
