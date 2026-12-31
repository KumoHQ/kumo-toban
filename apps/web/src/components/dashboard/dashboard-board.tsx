"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { isInTab, type IssueTab } from "@/components/issues/issue-ads";
import { IssueBoard } from "@/components/issues/issue-board";
import type { BoardOrder } from "@/components/issues/issue-filter-utils";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { useMoveCard } from "@/components/issues/use-move-card";
import { GroupHeading } from "@/components/ui/group-heading";
import { useFoldedGroups } from "@/hooks/use-folded-groups";

/** A board for each team below the other, as every team has its own workflow states. */
export function DashboardBoard({
  issues,
  teams,
  tab,
  orderBy,
  selectedIssueId,
  onIssueClick,
}: {
  issues: IssueRowData[];
  /** In the order to show them. Those without issues are left out. */
  teams: { _id: string; name: string }[];
  tab: IssueTab;
  orderBy: BoardOrder;
  selectedIssueId: string | null;
  onIssueClick: (issueId: string) => void;
}) {
  const folded = useFoldedGroups();
  const moveCard = useMoveCard();
  const workflows = useQuery(api.workflows.listByTeams, { teamIds: teams.map((t) => t._id as Id<"teams">) });
  if (!workflows) return <IssueBoard isLoading />;

  return teams.map((team, i) => {
    const cards = issues.filter((issue) => issue.teamId === team._id);
    if (cards.length === 0) return null;
    // The list folds the same teams under the same name.
    const id = `team:${team._id}`;
    const isOpen = folded.isOpen(id);
    return (
      <section key={team._id} aria-label={team.name}>
        <GroupHeading label={team.name} count={cards.length} isOpen={isOpen} onToggle={() => folded.toggle(id)} className="sticky top-0 z-10" />
        {isOpen && (
          <IssueBoard
            issues={cards}
            workflowStates={workflows.find((w) => w.teamId === team._id)?.states.filter((s) => isInTab(s, tab))}
            {...moveCard}
            orderBy={orderBy}
            selectedIssueId={selectedIssueId}
            onIssueClick={onIssueClick}
            lane={i}
          />
        )}
      </section>
    );
  });
}
