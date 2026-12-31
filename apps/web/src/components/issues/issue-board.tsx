"use client";

import * as React from "react";
import {
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  DragOverlay,
  closestCorners,
} from "@dnd-kit/core";
import { useIssueOrder } from "@/components/keyboard-navigation-context";
import { BoardColumn, useBoardSensors, type ColumnData } from "@/components/issues/board-column";
import { BoardCard } from "@/components/issues/board-card";
import { movedTo, withMoves, type Move } from "@/components/issues/board-moves";
import { Skeleton } from "@/components/ui/skeleton";
import { Columns3, Plus } from "lucide-react";
import type { WorkflowState } from "@/components/issues/issue-ads";
import type { BoardOrder } from "@/components/issues/issue-filter-utils";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { Button } from "@/components/ui/button";

/** How many cards a finished column shows before the rest go behind a button. */
const MAX_FINISHED = 10;

export function IssueBoard({
  issues,
  workflowStates,
  onStatusChange,
  onSortOrderChange,
  orderBy = "manual",
  selectedIssueId,
  onIssueClick,
  onCreateIssue,
  isLoading,
  workspaceSlug,
  lane,
}: {
  issues?: IssueRowData[];
  workflowStates?: (WorkflowState & { position: number })[];
  /** Whether it was saved. */
  onStatusChange?: (issueId: string, newStatus: string) => Promise<boolean>;
  onSortOrderChange?: (issueId: string, newSortOrder: number) => void;
  /** Column ordering: manual = drag order (sortOrder); newest/oldest = by creation. */
  orderBy?: BoardOrder;
  selectedIssueId?: string | null;
  onIssueClick?: (issueId: string) => void;
  onCreateIssue?: (status?: string) => void;
  isLoading?: boolean;
  workspaceSlug?: string;
  /** Its place from the top, where a page has a board for each team. */
  lane?: number;
}) {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [localIssues, setLocalIssues] = React.useState<IssueRowData[]>([]);
  const isDraggingRef = React.useRef(false);
  const savedRef = React.useRef(issues);
  savedRef.current = issues;
  /** Moves still being saved, by issue. */
  const movesRef = React.useRef(new Map<string, Move>());
  /** Finished columns that show all their cards. */
  const [expanded, setExpanded] = React.useState<string[]>([]);

  // Sync local state with server data — skip during active drag to prevent re-render loop
  React.useEffect(() => {
    if (issues && !isDraggingRef.current) {
      setLocalIssues(withMoves(issues, movesRef.current, workflowStates));
    }
  }, [issues, workflowStates]);

  const sensors = useBoardSensors();

  // Build columns from workflow states
  const columns: ColumnData[] = React.useMemo(() => {
    if (!workflowStates) return [];

    return [...workflowStates]
      .sort((a, b) => a.position - b.position)
      .map((state) => {
        const isFinished = state.type === "completed" || state.type === "cancelled";
        const inState = localIssues
          .filter((i) => i.status === state.name)
          .sort((a, b) =>
            orderBy === "newest"
              ? b.creationTime - a.creationTime
              : orderBy === "oldest"
                ? a.creationTime - b.creationTime
                : isFinished
                  ? // Nobody sorts finished work by hand, so what was finished last comes first.
                    (b.updatedAt ?? b.creationTime) - (a.updatedAt ?? a.creationTime)
                  : a.sortOrder - b.sortOrder,
          );
        const issues = isFinished && !expanded.includes(state.name) ? inState.slice(0, MAX_FINISHED) : inState;
        return { id: state.name, state, issues, hidden: inState.length - issues.length };
      });
  }, [workflowStates, localIssues, orderBy, expanded]);
  useIssueOrder(columns.flatMap((c) => c.issues), lane);

  const activeIssue = activeId
    ? localIssues.find((i) => i._id === activeId)
    : null;

  function findColumnOfIssue(issueId: string): string | undefined {
    const issue = localIssues.find((i) => i._id === issueId);
    return issue?.status;
  }

  function handleDragStart(event: DragStartEvent) {
    isDraggingRef.current = true;
    setActiveId(event.active.id as string);
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;

    const activeIssueId = active.id as string;
    const overId = over.id as string;

    // Find which column the active item is in
    const activeColumn = findColumnOfIssue(activeIssueId);

    // Determine target column
    let overColumn: string | undefined;
    // Check if over item is a column id
    const isOverColumn = columns.some((c) => c.id === overId);
    if (isOverColumn) {
      overColumn = overId;
    } else {
      overColumn = findColumnOfIssue(overId);
    }

    if (!activeColumn || !overColumn || activeColumn === overColumn) return;

    // Move issue to new column (optimistic update)
    const move = { status: overColumn, at: Date.now() };
    setLocalIssues((prev) => prev.map((i) => (i._id === activeIssueId ? movedTo(i, move, workflowStates) : i)));
  }

  function handleDragEnd(event: DragEndEvent) {
    isDraggingRef.current = false;
    const { active, over } = event;
    setActiveId(null);

    const activeIssueId = active.id as string;
    const issue = issues?.find((i) => i._id === activeIssueId);
    if (!issues || !issue || !over) {
      // Cancelled or dropped outside — revert to server state
      if (issues) setLocalIssues(withMoves(issues, movesRef.current, workflowStates));
      return;
    }

    // Determine target column
    const overId = over.id as string;
    const isOverColumn = columns.some((c) => c.id === overId);
    const targetColumn = isOverColumn ? overId : findColumnOfIssue(overId);

    const moves = movesRef.current;
    if (targetColumn && targetColumn !== (moves.get(activeIssueId) ?? issue).status) {
      const move = { status: targetColumn, at: Date.now() };
      moves.set(activeIssueId, move);
      void onStatusChange?.(activeIssueId, targetColumn).then((isSaved) => {
        // Not if it was moved again since.
        if (moves.get(activeIssueId) === move) moves.delete(activeIssueId);
        if (!isSaved && savedRef.current && !isDraggingRef.current) {
          setLocalIssues(withMoves(savedRef.current, moves, workflowStates));
        }
      });
    }
    // Also when it is back where it came from: on its way it counted as just finished.
    setLocalIssues(withMoves(issues, moves, workflowStates));

    // Calculate new sort order
    if (!isOverColumn) {
      const targetColumnIssues = localIssues
        .filter((i) => i.status === targetColumn && i._id !== activeIssueId)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

      const overIndex = targetColumnIssues.findIndex((i) => i._id === overId);
      if (overIndex >= 0) {
        const before = targetColumnIssues[overIndex - 1]?.sortOrder ?? 0;
        const after = targetColumnIssues[overIndex]?.sortOrder ?? before + 2000;
        const newSortOrder = Math.round((before + after) / 2);
        if (Number.isFinite(newSortOrder)) {
          onSortOrderChange?.(activeIssueId, newSortOrder);
        }
      }
    }
  }

  function handleDragCancel() {
    isDraggingRef.current = false;
    setActiveId(null);
    if (issues) setLocalIssues(withMoves(issues, movesRef.current, workflowStates));
  }

  if (isLoading) {
    return (
      <div className="flex gap-2 overflow-x-auto p-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex max-w-[320px] min-w-[230px] flex-1 flex-col gap-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (!issues || issues.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center py-16">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Columns3 className="size-10 stroke-1" />
          <p className="text-sm">No issues to display on the board.</p>
          {onCreateIssue && (
            <Button size="sm" variant="outline" onClick={() => onCreateIssue()}>
              <Plus className="size-4" />
              Create issue
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="flex flex-1 gap-2 overflow-x-auto p-3">
        {columns.map((column) => (
          <BoardColumn
            key={column.id}
            column={column}
            workspaceSlug={workspaceSlug}
            selectedIssueId={selectedIssueId}
            onIssueClick={onIssueClick}
            onCreateIssue={onCreateIssue}
            onShowHidden={() => setExpanded((names) => [...names, column.id])}
          />
        ))}
      </div>

      <DragOverlay>
        {activeIssue ? (
          <BoardCard issue={activeIssue} workspaceSlug={workspaceSlug} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
