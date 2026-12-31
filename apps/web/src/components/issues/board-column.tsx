"use client";

import { KeyboardCode, KeyboardSensor, PointerSensor, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { BoardCard } from "@/components/issues/board-card";
import type { WorkflowState } from "@/components/issues/issue-ads";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { StatusMark } from "@/components/issues/status-mark";

export type ColumnData = {
  id: string;
  state: WorkflowState;
  issues: IssueRowData[];
  /** How many more are in this state than `issues` has. */
  hidden?: number;
};

/** Enter is left out of the start keys, so that it can open the card. */
export function useBoardSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: {
        start: [KeyboardCode.Space],
        cancel: [KeyboardCode.Esc],
        end: [KeyboardCode.Space, KeyboardCode.Enter],
      },
    }),
  );
}

export function BoardColumn({
  column,
  selectedIssueId,
  onIssueClick,
  onCreateIssue,
  onShowHidden,
  workspaceSlug,
}: {
  column: ColumnData;
  selectedIssueId?: string | null;
  onIssueClick?: (issueId: string) => void;
  onCreateIssue?: (status: string) => void;
  onShowHidden?: () => void;
  workspaceSlug?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const { name, type, role } = column.state;
  const hidden = column.hidden ?? 0;

  return (
    <section
      aria-label={name}
      className={cn(
        "flex max-w-[320px] min-w-[230px] flex-1 flex-col rounded-[10px] bg-muted",
        isOver && "bg-selected ring-2 ring-selected-border",
      )}
    >
      <div className="flex h-10 shrink-0 items-center gap-2 pr-2 pl-3 text-[13px]">
        <StatusMark type={type} role={role} />
        <span className="truncate font-semibold">{name}</span>
        <span className="text-muted-foreground tabular-nums">{column.issues.length + hidden}</span>
        {onCreateIssue && (
          <Button
            variant="ghost"
            size="icon-xs"
            className="ml-auto text-muted-foreground"
            aria-label={`Create issue in ${name}`}
            onClick={() => onCreateIssue(name)}
          >
            <Plus className="size-4" />
          </Button>
        )}
      </div>

      <ScrollArea className="flex-1">
        <div ref={setNodeRef} className="flex min-h-[100px] flex-col gap-2 p-1.5 pt-0.5">
          <SortableContext items={column.issues.map((i) => i._id)} strategy={verticalListSortingStrategy}>
            {column.issues.map((issue) => (
              <BoardCard
                key={issue._id}
                issue={issue}
                isSelected={selectedIssueId === issue._id}
                workspaceSlug={workspaceSlug}
                onClick={() => onIssueClick?.(issue._id)}
              />
            ))}
          </SortableContext>
          {hidden > 0 && (
            <Button variant="ghost" size="sm" className="self-start font-normal text-muted-foreground" onClick={onShowHidden}>
              {hidden} more
            </Button>
          )}
        </div>
      </ScrollArea>
    </section>
  );
}
