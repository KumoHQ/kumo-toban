"use client";

import { ChevronDown, LayoutList, Plus } from "lucide-react";
import { useIssueOrder } from "@/components/keyboard-navigation-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useFoldedGroups } from "@/hooks/use-folded-groups";
import type { Person } from "@/lib/crew";
import { TURNS, turnOf } from "@/lib/my-issues";
import { cn } from "@/lib/utils";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { inListOrder, isInTab, type IssueTab, type WorkflowState } from "@/components/issues/issue-ads";
import { IssueRow } from "@/components/issues/issue-row";
import { statesOf, type IssueRowData } from "@/components/issues/issue-rows";
import { PriorityIcon, priorityConfig, type Priority } from "@/components/issues/priority-icon";
import { StatusMark } from "@/components/issues/status-mark";

/** What a saved view can group by. */
export type SavedGroupBy = "status" | "priority" | "assignee" | "milestone" | "none";
/**
 * "turn" is for My issues: where each issue stands with the person looking.
 * "team" and "holder" (the person who has it now) are for the dashboard.
 */
export type GroupBy = SavedGroupBy | "turn" | "team" | "holder";

type Group = {
  key: string;
  label: string;
  issues: IssueRowData[];
  hint?: string;
  state?: WorkflowState;
  priority?: Priority;
  person?: Person | null;
  startsClosed?: boolean;
};

const NOBODY = "nobody";
const PRIORITIES: Priority[] = ["urgent", "high", "medium", "low", "none"];

function groupIssues(issues: IssueRowData[], groupBy: GroupBy, me: string, workflowStates?: WorkflowState[]): Group[] {
  const groups = new Map<string, Group>();
  // The groups named here come first, in this order; the rest follow as their issues appear.
  if (groupBy === "status") {
    for (const state of inListOrder(workflowStates ?? statesOf(issues))) {
      groups.set(state.name, { key: state.name, label: state.name, issues: [], state });
    }
  } else if (groupBy === "priority") {
    for (const priority of PRIORITIES) {
      groups.set(priority, { key: priority, label: priorityConfig[priority].label, issues: [], priority });
    }
  } else if (groupBy === "assignee") {
    groups.set("unassigned", { key: "unassigned", label: "Unassigned", issues: [] });
  } else if (groupBy === "milestone") {
    // The unplanned pile is the one worth seeing at the top when you are grouping by milestone at all.
    groups.set("none", { key: "none", label: "No milestone", issues: [] });
  } else if (groupBy === "turn") {
    for (const [key, turn] of Object.entries(TURNS)) {
      groups.set(key, { key, ...turn, issues: [], startsClosed: key === "finished" });
    }
  }

  for (const issue of issues) {
    const [key, label] = groupOf(issue, groupBy, me);
    const group = groups.get(key) ?? { key, label, issues: [], person: groupBy === "holder" ? holderOf(issue) : undefined };
    group.issues.push(issue);
    groups.set(key, group);
  }
  const found = [...groups.values()].filter((g) => g.issues.length > 0);
  if (groupBy !== "team" && groupBy !== "holder") return found;
  // By name, after the issues that nobody has.
  return found.sort((a, b) => Number(b.key === NOBODY) - Number(a.key === NOBODY) || a.label.localeCompare(b.label));
}

function holderOf({ crew }: IssueRowData): Person | null | undefined {
  return crew.slots.find((s) => s.role === crew.holder)?.person;
}

function groupOf(issue: IssueRowData, groupBy: GroupBy, me: string): [key: string, label: string] {
  switch (groupBy) {
    case "status":
      return [issue.status, issue.status];
    case "priority":
      return [issue.priority, issue.priority];
    case "assignee": {
      const person = issue.crew.slots.find((s) => s.person)?.person;
      return person ? [person._id, person.name ?? "Unknown"] : ["unassigned", "Unassigned"];
    }
    case "holder": {
      const person = holderOf(issue);
      return person ? [person._id, person.name ?? "Unknown"] : [NOBODY, "Nobody has it"];
    }
    case "team":
      return [issue.teamId, issue.teamName ?? "Unknown team"];
    case "milestone":
      return [issue.milestoneId ?? "none", issue.milestoneName ?? "Unknown milestone"];
    case "turn": {
      const turn = turnOf(issue, me);
      return [turn, TURNS[turn].label];
    }
    case "none":
      return ["all", "All issues"];
  }
}

export function IssueList({
  issues,
  workflowStates,
  groupBy = "status",
  tab,
  me = "",
  selectedIssueId,
  onIssueClick,
  onCreateIssue,
  isLoading,
  selection,
  showTeam,
}: {
  issues?: IssueRowData[];
  /** The team's states, in board order. Omit where the list spans teams. */
  workflowStates?: WorkflowState[];
  groupBy?: GroupBy;
  /** On Active, the states that are not start folded. */
  tab?: IssueTab;
  /** My user id, for grouping by "turn". */
  me?: string;
  selectedIssueId?: string | null;
  onIssueClick?: (issueId: string) => void;
  onCreateIssue?: (status?: string) => void;
  isLoading?: boolean;
  selection?: {
    isSelected: (id: string) => boolean;
    toggle: (id: string) => void;
  };
  // Pass in cross-team views (my-issues, saved views, projects); omit inside a
  // single team's list where the chip is the same on every row.
  showTeam?: boolean;
}) {
  const folded = useFoldedGroups();
  const groups = groupIssues(issues ?? [], groupBy, me, workflowStates).map((group) => {
    const isAside = tab === "active" && !!group.state && !isInTab(group.state, tab);
    // Its own memory: opening Done on Active must not fold it on All.
    const id = `${isAside ? tab : groupBy}:${group.key}`;
    return { ...group, id, isOpen: groupBy === "none" || folded.isOpen(id, isAside || group.startsClosed) };
  });
  const isTurn = groupBy === "turn";
  useIssueOrder(groups.flatMap((g) => (g.isOpen ? g.issues : [])));

  if (isLoading) {
    return (
      <div className="flex flex-col gap-1 p-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center py-16">
        <EmptyState
          icon={LayoutList}
          title="No issues found"
          description="Adjust the filters, or start something new."
          action={
            onCreateIssue && (
              <Button size="sm" variant="outline" onClick={() => onCreateIssue()}>
                <Plus className="size-4" />
                Create issue
              </Button>
            )
          }
        />
      </div>
    );
  }

  return (
    <div className="@container flex flex-col">
      {groups.map((group) => {
        const checked = group.issues.filter((i) => selection?.isSelected(i._id));
        const allChecked = checked.length === group.issues.length;
        return (
          <section key={group.id} aria-label={group.label}>
            {groupBy !== "none" && (
              <div
                className={cn(
                  "group/header sticky top-(--page-header,0px) z-10 flex h-[34px] items-center gap-2 border-b bg-muted pr-3.5 text-[13px]",
                  isTurn && "h-11 bg-background",
                )}
              >
                <button
                  type="button"
                  aria-expanded={group.isOpen}
                  onClick={() => folded.toggle(group.id)}
                  className={cn(
                    "flex h-full min-w-0 cursor-pointer items-center gap-2.5 pl-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                    isTurn && "pr-1 pl-5",
                  )}
                >
                  <ChevronDown
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground",
                      !group.isOpen && "-rotate-90",
                      // After the words, so the headings line up with the rest of the page.
                      isTurn && "order-last opacity-0 group-hover/header:opacity-100 [@media(hover:none)]:opacity-100",
                      isTurn && !group.isOpen && "opacity-100",
                    )}
                  />
                  {group.state && <StatusMark type={group.state.type} role={group.state.role} />}
                  {group.priority && <PriorityIcon priority={group.priority} />}
                  {group.person && <PersonAvatar person={group.person} hasIt />}
                  <span className={cn("truncate font-semibold", isTurn && "text-sm")}>{group.label}</span>
                  <span className="text-muted-foreground tabular-nums">{group.issues.length}</span>
                  {group.hint && <span className="truncate pl-2.5 text-muted-foreground @max-lg:hidden">{group.hint}</span>}
                </button>
                {selection && (
                  <Checkbox
                    checked={allChecked}
                    indeterminate={checked.length > 0 && !allChecked}
                    onCheckedChange={() => {
                      for (const issue of allChecked ? checked : group.issues) {
                        if (allChecked || !selection.isSelected(issue._id)) selection.toggle(issue._id);
                      }
                    }}
                    aria-label={`Select all in ${group.label}`}
                    title={`Select all in ${group.label}`}
                    className={cn(
                      "ml-1 cursor-pointer opacity-0 group-hover/header:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100",
                      checked.length > 0 && "opacity-100",
                    )}
                  />
                )}
                {groupBy === "status" && onCreateIssue && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="ml-auto text-muted-foreground"
                    aria-label={`Create issue in ${group.label}`}
                    onClick={() => onCreateIssue(group.key)}
                  >
                    <Plus className="size-4" />
                  </Button>
                )}
              </div>
            )}
            {group.isOpen && (
              <div className="divide-y border-b">
                {group.issues.map((issue) => (
                  <IssueRow
                    key={issue._id}
                    issue={issue}
                    isSelected={selectedIssueId === issue._id}
                    onClick={() => onIssueClick?.(issue._id)}
                    showCheckbox={!!selection}
                    isChecked={selection?.isSelected(issue._id)}
                    onCheckToggle={() => selection?.toggle(issue._id)}
                    showTeam={showTeam}
                    showStatusName={groupBy !== "status" && !isTurn}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
