"use client";

import * as React from "react";
import { useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { toast } from "sonner";
import { X, Loader2, ArrowRightLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/components/workspace-provider";
import { PriorityIcon, type Priority } from "@/components/issues/priority-icon";
import { StatusMark } from "@/components/issues/status-mark";
import type { WorkflowState } from "@/components/issues/issue-ads";
import { getErrorMessage } from "@/lib/utils";
import { MoveIssuesDialog } from "@/components/issues/move-issues-dialog";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";

type Member = {
  userId: string;
  user?: { _id: string; name?: string } | null;
};

type Cycle = {
  _id: string;
  name: string;
  status: "draft" | "active" | "completed";
};

const priorities: { value: Priority; label: string }[] = [
  { value: "urgent", label: "Urgent" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "none", label: "No priority" },
];

export function BulkActionBar({
  selectedIds,
  selectedCount,
  onDeselectAll,
  workflowStates,
  members,
  cycles,
}: {
  selectedIds: Set<string>;
  selectedCount: number;
  onDeselectAll: () => void;
  workflowStates?: WorkflowState[];
  members?: Member[];
  cycles?: Cycle[];
}) {
  const { workspaceId } = useWorkspace();
  const bulkUpdate = useMutation(api.issues.bulkUpdate);
  const addIssuesToCycle = useMutation(api.cycles.addIssues);
  const removeIssuesFromCycle = useMutation(api.cycles.removeIssues);
  const [isUpdating, setIsUpdating] = React.useState(false);
  const [moveOpen, setMoveOpen] = React.useState(false);

  const issueIds = Array.from(selectedIds) as Id<"issues">[];

  async function handleStatusChange(status: string) {
    setIsUpdating(true);
    try {
      await bulkUpdate({ issueIds, status });
      toast.success(`Updated ${selectedCount} issue${selectedCount !== 1 ? "s" : ""}`);
      onDeselectAll();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update issues"));
    } finally {
      setIsUpdating(false);
    }
  }

  async function handlePriorityChange(priority: Priority) {
    setIsUpdating(true);
    try {
      await bulkUpdate({ issueIds, priority });
      toast.success(`Updated ${selectedCount} issue${selectedCount !== 1 ? "s" : ""}`);
      onDeselectAll();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update issues"));
    } finally {
      setIsUpdating(false);
    }
  }

  async function handleAssigneeChange(userId: string) {
    setIsUpdating(true);
    try {
      await bulkUpdate({ issueIds, developerId: userId as Id<"users"> });
      toast.success(`Assigned ${selectedCount} issue${selectedCount !== 1 ? "s" : ""}`);
      onDeselectAll();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to assign issues"));
    } finally {
      setIsUpdating(false);
    }
  }

  /** Null takes them out of whichever cycle each one is in. */
  async function handleCycleChange(cycleId: string | null) {
    setIsUpdating(true);
    try {
      if (cycleId) await addIssuesToCycle({ cycleId: cycleId as Id<"cycles">, issueIds });
      else await removeIssuesFromCycle({ workspaceId, issueIds });
      toast.success(`${cycleId ? "Added" : "Removed"} ${selectedCount} issue${selectedCount !== 1 ? "s" : ""} ${cycleId ? "to" : "from"} cycle`);
      onDeselectAll();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to change the cycle"));
    } finally {
      setIsUpdating(false);
    }
  }

  if (selectedCount === 0) return null;

  const availableCycles = cycles?.filter((c) => c.status !== "completed") ?? [];

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl border bg-popover px-4 py-2.5 shadow-overlay">
      {isUpdating && <Loader2 className="size-4 animate-spin" />}

      <span className="text-sm font-medium tabular-nums">
        {selectedCount} selected
      </span>

      <div className="h-4 w-px bg-border mx-1" />

      {/* Status */}
      {workflowStates && workflowStates.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" disabled={isUpdating} />}>
            Status
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuGroup>
              <DropdownMenuLabel>Set status</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {workflowStates.map((state) => (
                <DropdownMenuItem
                  key={state.name}
                  onClick={() => handleStatusChange(state.name)}
                >
                  <StatusMark type={state.type} role={state.role} />
                  {state.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {/* Priority */}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" disabled={isUpdating} />}>
          Priority
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Set priority</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {priorities.map((p) => (
              <DropdownMenuItem
                key={p.value}
                onClick={() => handlePriorityChange(p.value)}
              >
                <PriorityIcon priority={p.value} className="size-3.5" />
                {p.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Assignee */}
      {members && members.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" disabled={isUpdating} />}>
            Assignee
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuGroup>
              <DropdownMenuLabel>Assign to</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {members.map((m) => (
                <DropdownMenuItem
                  key={m.userId}
                  onClick={() => handleAssigneeChange(m.userId)}
                >
                  {m.user?.name ?? "Unknown"}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {/* Cycle */}
      {availableCycles.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" disabled={isUpdating} />}>
            Cycle
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuGroup>
              <DropdownMenuLabel>Add to cycle</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {availableCycles.map((c) => (
                <DropdownMenuItem
                  key={c._id}
                  onClick={() => handleCycleChange(c._id)}
                >
                  {c.name}
                  {c.status === "active" && (
                    <span className="ml-1 text-xs text-[var(--success)]">(active)</span>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => handleCycleChange(null)}>No cycle</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <Button
        variant="ghost"
        size="sm"
        disabled={isUpdating}
        onClick={() => setMoveOpen(true)}
      >
        <ArrowRightLeft className="size-4" />
        Move
      </Button>

      <div className="h-4 w-px bg-border mx-1" />

      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onDeselectAll}
        title="Deselect all"
      >
        <X className="size-4" />
      </Button>

      <MoveIssuesDialog
        open={moveOpen}
        onOpenChange={setMoveOpen}
        issueIds={Array.from(selectedIds)}
        onMoved={onDeselectAll}
      />
    </div>
  );
}
