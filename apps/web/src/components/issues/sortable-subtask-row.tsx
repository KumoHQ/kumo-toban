"use client";

import * as React from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { Person } from "@/lib/crew";
import { cn } from "@/lib/utils";
import { PersonAvatar } from "@/components/issues/crew-strip";
import type { WorkflowState } from "@/components/issues/issue-ads";
import { StatusMark } from "@/components/issues/status-mark";

export type SortableSubtaskRowProps = {
  /** Stable Convex id used as the sortable id. */
  id: string;
  /** Display identifier, e.g. "ENG-42". */
  identifier: string;
  /** Row title. */
  title: string;
  status: WorkflowState;
  /** Whoever has it now. */
  holder: Person | null;
  /** Fires when the user clicks the row body (not the grip). Use this to navigate. */
  onOpen: () => void;
};

/**
 * One subtask row with a drag handle.
 *
 * The whole row is clickable (navigates via `onOpen`) except for the grip
 * handle on the left, which is the only drag target. This keeps click and
 * drag unambiguous — @dnd-kit's `PointerSensor` `activationConstraint`
 * further prevents a stray pointer-down on the grip from starting a drag.
 *
 * On desktop the grip fades in on row hover (via `group-hover`). On touch
 * devices it stays visible.
 */
export function SortableSubtaskRow({
  id,
  identifier,
  title,
  status,
  holder,
  onOpen,
}: SortableSubtaskRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "group relative flex items-center text-[13px] hover:bg-accent",
        isDragging && "z-10",
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label="Drag to reorder. Press space to pick up, arrow keys to move, space to drop."
        className={cn(
          "absolute inset-y-0 -left-5 flex w-5 cursor-grab touch-none items-center justify-center",
          "text-muted-foreground opacity-0 transition-opacity",
          "group-hover:opacity-100 focus-visible:opacity-100",
          "active:cursor-grabbing",
          // Always visible on touch where hover doesn't exist.
          "[@media(hover:none)]:opacity-100",
        )}
      >
        <GripVertical className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-9 min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        <StatusMark type={status.type} role={status.role} label={status.name} />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {identifier}
        </span>
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {holder && (
          <span title={`${holder.name ?? "Unknown"} has it now`}>
            <PersonAvatar person={holder} />
            <span className="sr-only">{holder.name ?? "Unknown"} has it now</span>
          </span>
        )}
      </button>
    </div>
  );
}
