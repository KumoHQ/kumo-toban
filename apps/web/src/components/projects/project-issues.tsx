"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CalendarRange, Plus } from "lucide-react";
import { useCreateIssue } from "@/components/create-issue-context";
import { IssueBoard } from "@/components/issues/issue-board";
import { applyIssueFilters } from "@/components/issues/issue-filter-utils";
import { ActiveFilters, IssueFilters } from "@/components/issues/issue-filters";
import { IssueList } from "@/components/issues/issue-list";
import { type IssueRowData, statesOf } from "@/components/issues/issue-rows";
import { ISSUE_VIEWS } from "@/components/issues/list-board-switch";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { useMoveCard } from "@/components/issues/use-move-card";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { useWorkspace } from "@/components/workspace-provider";
import { useStoredValue } from "@/hooks/use-stored-value";
import { holderIn } from "@/lib/crew";
import { cn } from "@/lib/utils";
import { boardTeams, pickBoardTeam } from "@/components/projects/project-board";
import type { Project } from "@/components/projects/project-overview";
import { ProjectTimeline } from "@/components/projects/project-timeline";

const VIEWS = [...ISSUE_VIEWS, { value: "timeline", label: "Timeline", icon: CalendarRange }] as const;

/** The project's issues as a board, a list or a timeline. `rows` are the same issues, ready to show. */
export function ProjectIssues({
  project,
  issues,
  rows,
}: {
  project: Project;
  issues: FunctionReturnType<typeof api.issues.list> | undefined;
  rows: IssueRowData[] | undefined;
}) {
  const projectId = project._id;
  const { workspaceId, slug } = useWorkspace();
  const { openCreateIssue } = useCreateIssue();
  const { searchParams, updateParams, filters, search, orderBy, selectedIssueId, openIssue } = useIssueParams();
  const members = useQuery(api.members.list, { workspaceId });
  const labels = useQuery(api.labels.list, { workspaceId });
  const moveCard = useMoveCard();

  const matching = new Set<string>(applyIssueFilters(issues ?? [], filters, search).map((i) => i._id));
  const shown = rows?.filter((r) => matching.has(r._id));

  // Opens on the board; each person's last choice is remembered.
  const [storedView, storeView] = useStoredValue("kumo:project-issues-view");
  const view = VIEWS.find((v) => v.value === storedView)?.value ?? "board";
  // A board shows one team's workflow states, so a project spanning teams shows one team at a time.
  const [rememberedTeam, rememberTeam] = useStoredValue(`kumo:project-board-team:${projectId}`);
  const spansTeams = boardTeams(rows ?? []).length > 1;
  // Teams with a match, or a milestone's link could open on a team that has nothing in it.
  const teams = boardTeams(shown?.length ? shown : (rows ?? []));
  const teamId = pickBoardTeam(teams, searchParams.get("team"), rememberedTeam) as Id<"teams"> | null;
  const states = useQuery(api.workflows.listByTeam, teamId ? { teamId } : "skip");
  const createOptions = view === "board" && teamId ? { projectId, teamId } : { projectId };

  const filterProps = {
    filters,
    onFiltersChange: updateParams,
    workflowStates: view === "board" && states ? states : statesOf(issues ?? []),
    members,
    labels,
    milestones: project.milestones.map((m) => ({ ...m, projectName: project.name })),
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="@container/header flex flex-wrap items-center gap-2 border-b px-5 py-2">
        {view === "board" && spansTeams && (
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Team">
            {teams.map((t) => (
              <Button
                key={t.teamId}
                size="sm"
                variant={t.teamId === teamId ? "secondary" : "ghost"}
                aria-pressed={t.teamId === teamId}
                onClick={() => {
                  rememberTeam(t.teamId);
                  updateParams({ team: t.teamId });
                }}
              >
                {t.teamName}
                <span className="text-muted-foreground tabular-nums">{t.count}</span>
              </Button>
            ))}
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <IssueFilters
            {...filterProps}
            search={search}
            onSearchChange={(q) => updateParams({ q: q || null })}
            {...(view === "board" && {
              orderBy,
              onOrderByChange: (order) => updateParams({ order: order === "manual" ? null : order }),
            })}
          />
          <Segmented label="View" value={view} options={VIEWS} onChange={storeView} />
          {/* On a phone the + in each column and group does it. The timeline has none. */}
          <Button variant="outline" size="sm" className={cn(view !== "timeline" && "max-md:hidden")} onClick={() => openCreateIssue(createOptions)}>
            <Plus />
            Create issue
          </Button>
        </div>
      </div>
      <ActiveFilters {...filterProps} />
      {view === "board" ? (
        <IssueBoard
          issues={shown?.filter((r) => r.teamId === teamId)}
          workflowStates={states}
          {...moveCard}
          orderBy={orderBy}
          selectedIssueId={selectedIssueId}
          onIssueClick={openIssue}
          onCreateIssue={(status) => openCreateIssue({ ...createOptions, status })}
          isLoading={issues === undefined || (teamId !== null && states === undefined)}
          workspaceSlug={slug}
        />
      ) : view === "list" ? (
        <IssueList
          showTeam
          issues={shown}
          selectedIssueId={selectedIssueId}
          onIssueClick={openIssue}
          onCreateIssue={(status) => openCreateIssue({ projectId, status })}
          isLoading={issues === undefined}
        />
      ) : (
        <ProjectTimeline
          issues={(issues ?? [])
            .filter((i) => matching.has(i._id))
            .map((issue) => ({
              ...issue,
              statusType: issue.statusType ?? "unstarted",
              holder: holderIn(rows?.find((r) => r._id === issue._id)?.crew),
            }))}
          milestones={project.milestones}
          onIssueClick={openIssue}
        />
      )}
    </div>
  );
}
