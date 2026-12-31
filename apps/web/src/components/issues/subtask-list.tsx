"use client";

import * as React from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import type { Role } from "@kumo-toban/backend/convex/lib/roles";
import { useWorkspace } from "@/components/workspace-provider";
import { useCreateIssue } from "@/components/create-issue-context";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/utils";

import { crewOf, peopleById, type IssueRoles } from "@/lib/crew";

import type { WorkflowStateType } from "@/components/issues/issue-ads";
import { AddButton, SectionHeading } from "@/components/issues/section-heading";
import { SortableSubtaskRow } from "@/components/issues/sortable-subtask-row";
import {
  computeSortOrder,
  needsRenumber,
} from "@/components/issues/compute-sort-order";

type SubtaskRow = IssueRoles & {
  _id: Id<"issues">;
  identifier: string;
  title: string;
  sortOrder: number;
  status: string;
  statusType?: WorkflowStateType;
  statusRole?: Role;
};

export type SubtaskListProps = {
  /** The parent issue id. */
  issueId: Id<"issues">;
  /** The parent's team (used when opening the create-subtask dialog). */
  teamId: Id<"teams">;
  /** Whether the user can add subtasks here. Hidden when the current issue is itself a subtask (single-level nesting). */
  canCreate: boolean;
  onOpenIssue: (issue: { _id: string; identifier: string }) => void;
};

/**
 * The "Sub-issues" section of an open issue.
 *
 * Renders the header + "Add" button, fetches the parent's children via the
 * reactive issues.list query, and lets the user drag rows to reorder them.
 * On drop, computes a midpoint sortOrder and calls updateSortOrder. Falls
 * back to renumberChildren when precision is about to run out.
 */
export function SubtaskList({ issueId, teamId, canCreate, onOpenIssue }: SubtaskListProps) {
  const { workspaceId } = useWorkspace();
  const { openCreateIssue } = useCreateIssue();

  const subtasks = useQuery(api.issues.list, {
    workspaceId,
    parentIssueId: issueId,
  }) as SubtaskRow[] | undefined;
  const members = useQuery(api.members.list, { workspaceId });
  const people = peopleById(members);

  const updateSortOrder = useMutation(api.issues.updateSortOrder);
  const renumberChildren = useMutation(api.issues.renumberChildren);

  // Optimistic local order. Mirrors the server order except briefly during a
  // drag, when the client reorders the array immediately for a no-flicker
  // update. Reconciles to the server order on each query settle.
  const [optimisticOrder, setOptimisticOrder] = React.useState<
    SubtaskRow[] | null
  >(null);

  const rows = React.useMemo<SubtaskRow[]>(() => {
    if (optimisticOrder) return optimisticOrder;
    return subtasks ?? [];
  }, [optimisticOrder, subtasks]);

  // Drop the optimistic override as soon as the server order matches it.
  // Compare by id sequence; sortOrder values may differ slightly.
  React.useEffect(() => {
    if (!optimisticOrder || !subtasks) return;
    const sameLength = optimisticOrder.length === subtasks.length;
    const sameIds =
      sameLength &&
      optimisticOrder.every((row, i) => row._id === subtasks[i]._id);
    if (sameIds) setOptimisticOrder(null);
  }, [subtasks, optimisticOrder]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = React.useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const current = optimisticOrder ?? subtasks;
      if (!current) return;

      const oldIndex = current.findIndex((r) => r._id === active.id);
      const newIndex = current.findIndex((r) => r._id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;

      // Optimistic reorder — apply locally first for no-flicker movement.
      const next = arrayMove(current, oldIndex, newIndex);
      setOptimisticOrder(next);

      // Compute sortOrder based on neighbors AFTER the move (excluding the
      // moved item, which is what computeSortOrder expects).
      const withoutMoved = next.filter((r) => r._id !== active.id);
      const movedIntoIndex = newIndex;

      try {
        if (needsRenumber(withoutMoved, movedIntoIndex)) {
          // Re-space first, then apply the reorder using the deterministic
          // post-renumber layout. renumberChildren assigns (i+1)*1024 to
          // each child in the server's current sorted order (== `current`
          // here, the pre-drag order). So after renumber we know every
          // item's new sortOrder without having to wait for a Convex
          // settle. We compute X's target by looking up the post-drag
          // neighbors' indices in `current` and taking the midpoint of
          // their known post-renumber sortOrders.
          await renumberChildren({ parentIssueId: issueId });

          const postRenumberSort = (id: Id<"issues"> | undefined) => {
            if (!id) return null;
            const idx = current.findIndex((r) => r._id === id);
            return idx === -1 ? null : (idx + 1) * 1024;
          };

          const prevId = next[movedIntoIndex - 1]?._id as
            | Id<"issues">
            | undefined;
          const nextId = next[movedIntoIndex + 1]?._id as
            | Id<"issues">
            | undefined;
          const prevSort = postRenumberSort(prevId);
          const nextSort = postRenumberSort(nextId);

          let retrySortOrder: number;
          if (prevSort !== null && nextSort !== null) {
            retrySortOrder = (prevSort + nextSort) / 2;
          } else if (prevSort !== null) {
            retrySortOrder = prevSort + 1024;
          } else if (nextSort !== null) {
            retrySortOrder = nextSort - 1024;
          } else {
            retrySortOrder = 1024;
          }

          await updateSortOrder({
            issueId: active.id as Id<"issues">,
            sortOrder: retrySortOrder,
          });
          return;
        }

        const nextSortOrder = computeSortOrder(withoutMoved, movedIntoIndex);
        await updateSortOrder({
          issueId: active.id as Id<"issues">,
          sortOrder: nextSortOrder,
        });
      } catch (err) {
        setOptimisticOrder(null);
        toast.error(getErrorMessage(err, "Failed to reorder subtask"));
      }
    },
    [optimisticOrder, subtasks, issueId, renumberChildren, updateSortOrder],
  );

  const ids = React.useMemo(() => rows.map((r) => r._id), [rows]);

  if (!subtasks) return null;
  const add = () => openCreateIssue({ parentIssueId: issueId, teamId });
  if (rows.length === 0) return canCreate ? <AddButton onClick={add}>Sub-issue</AddButton> : null;

  const done = rows.filter((r) => r.statusType === "completed").length;

  return (
    <section>
      <SectionHeading title="Sub-issues" count={`${done} of ${rows.length}`}>
        {canCreate && (
          <Button variant="ghost" size="icon-sm" onClick={add} aria-label="Add sub-issue" title="Add sub-issue">
            <Plus />
          </Button>
        )}
      </SectionHeading>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <div className="flex flex-col divide-y border-b">
            {rows.map((row) => {
              const crew = crewOf(row, people);
              return (
                <SortableSubtaskRow
                  key={row._id}
                  id={row._id}
                  identifier={row.identifier}
                  title={row.title}
                  status={{ name: row.status, type: row.statusType, role: row.statusRole }}
                  holder={crew.slots.find((slot) => slot.role === crew.holder)?.person ?? null}
                  onOpen={() => onOpenIssue(row)}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
    </section>
  );
}
