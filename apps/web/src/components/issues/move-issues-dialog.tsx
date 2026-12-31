"use client";

import * as React from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { toast } from "sonner";

import { getErrorMessage } from "@/lib/utils";
import { useWorkspace } from "@/components/workspace-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";

type Team = { _id: string; name: string; identifier: string };
type State = { _id: string; name: string; isDefault: boolean };

/**
 * Move one or many issues to another team.
 *
 * Shared by the bulk action bar and the per-issue "…" menu — a single move is
 * just a batch of one, and both need the same two choices.
 */
export function MoveIssuesDialog({
  open,
  onOpenChange,
  issueIds,
  excludeTeamId,
  onMoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issueIds: string[];
  /** Hidden from the list — the team the issues are already in, when they share one. */
  excludeTeamId?: string;
  onMoved?: () => void;
}) {
  const { workspaceId } = useWorkspace();
  const teams = useQuery(api.teams.list, { workspaceId });
  const bulkMove = useMutation(api.issues.bulkMoveToTeam);

  const [targetTeamId, setTargetTeamId] = React.useState<string>("");
  const [targetStatus, setTargetStatus] = React.useState<string>("");
  const [isMoving, setIsMoving] = React.useState(false);

  const states = useQuery(
    api.workflows.listByTeam,
    targetTeamId ? { teamId: targetTeamId as Id<"teams"> } : "skip",
  ) as State[] | undefined;

  const options: Team[] = React.useMemo(
    () =>
      (teams ?? []).filter((t: Team) => t._id !== excludeTeamId),
    [teams, excludeTeamId],
  );

  // Reset each time it opens, so a previous target does not leak into the next
  // move — picking the wrong team in bulk is expensive to undo.
  React.useEffect(() => {
    if (open) {
      setTargetTeamId("");
      setTargetStatus("");
    }
  }, [open]);

  React.useEffect(() => {
    if (!states || states.length === 0) {
      setTargetStatus("");
      return;
    }
    const fallback = states.find((s) => s.isDefault) ?? states[0]!;
    setTargetStatus(fallback.name);
  }, [states]);

  async function handleMove() {
    if (!targetTeamId) return;
    setIsMoving(true);
    try {
      const result = await bulkMove({
        issueIds: issueIds as Id<"issues">[],
        targetTeamId: targetTeamId as Id<"teams">,
        targetStatus: targetStatus || undefined,
      });
      const target = options.find((t) => t._id === targetTeamId);
      const moved = result?.moved ?? 0;
      const skipped = result?.skipped ?? 0;
      toast.success(
        `Moved ${moved} ${moved === 1 ? "issue" : "issues"} to ${target?.name ?? "the selected team"}` +
          (skipped > 0 ? ` — ${skipped} already there` : ""),
      );
      onOpenChange(false);
      onMoved?.();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to move issues"));
    } finally {
      setIsMoving(false);
    }
  }

  const count = issueIds.length;
  const targetName = options.find((t) => t._id === targetTeamId)?.name;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* The dialog is portalled in the DOM but still bubbles through the React
          tree, so a click inside it would reach the issue row that opened it
          and navigate away mid-move. */}
      <DialogContent
        className="sm:max-w-md"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <DialogHeader>
          <DialogTitle>
            Move {count} {count === 1 ? "issue" : "issues"} to another team
          </DialogTitle>
          <DialogDescription>
            {count === 1 ? "It keeps its" : "They keep their"} identifier
            {count === 1 ? "" : "s"}.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Team</Label>
            {options.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No other teams available in this workspace.
              </p>
            ) : (
              <Select
                value={targetTeamId}
                onValueChange={(v) => v && setTargetTeamId(v)}
              >
                <SelectTrigger className="w-full">
                  <span className="flex flex-1 truncate text-left">
                    {targetName ?? "Select team"}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {options.map((team) => (
                    <SelectItem
                      key={team._id}
                      value={team._id}
                      label={`${team.name} (${team.identifier})`}
                    >
                      <span className="flex items-center gap-2">
                        {team.name}
                        <span className="text-xs text-muted-foreground">
                          {team.identifier}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="grid gap-2">
            <Label>Status</Label>
            <Select
              value={targetStatus}
              onValueChange={(v) => v && setTargetStatus(v)}
            >
              <SelectTrigger className="w-full" disabled={!targetTeamId}>
                <span className="flex flex-1 truncate text-left">
                  {targetStatus || "Select a team first"}
                </span>
              </SelectTrigger>
              <SelectContent>
                {(states ?? []).map((state) => (
                  <SelectItem key={state._id} value={state.name} label={state.name}>
                    {state.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Teams share no status names, so a move always replaces the status.
              Said here rather than behind a second confirm — the consequence is
              the part that is invisible, not the action. */}
          {targetTeamId && (
            <p className="text-xs text-muted-foreground">
              {count === 1 ? "This issue" : `All ${count} issues`} will move to{" "}
              <span className="text-foreground">{targetStatus}</span>.{" "}
              {count === 1 ? "Its current status" : "Their current statuses"}{" "}
              will be replaced.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={isMoving}
          >
            Cancel
          </Button>
          <Button onClick={handleMove} disabled={!targetTeamId || isMoving}>
            {isMoving ? "Moving..." : "Move"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
