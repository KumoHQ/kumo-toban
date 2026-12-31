"use client";

import * as React from "react";
import { MoreHorizontal } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoveIssuesDialog } from "@/components/issues/move-issues-dialog";
import { useCreateIssue } from "@/components/create-issue-context";

/**
 * Per-issue quick actions, reachable without opening the issue.
 *
 * Rows and board cards are both <button> elements, so the trigger renders as a
 * span — a nested button is invalid markup. Clicks are stopped from reaching
 * the row (which opens the issue) and, on a board card, from starting a drag.
 */
export function IssueActionsMenu({
  issueId,
  teamId,
  className,
}: {
  issueId: string;
  /** Hidden from the move dialog's team list. */
  teamId?: string;
  className?: string;
}) {
  const [moveOpen, setMoveOpen] = React.useState(false);
  const { openCreateIssue } = useCreateIssue();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          // A row/card is itself a <button>, so the trigger cannot be one too.
          nativeButton={false}
          render={<span role="button" tabIndex={0} aria-label="Issue actions" />}
          onClick={(e: React.MouseEvent) => e.stopPropagation()}
          onPointerDown={(e: React.PointerEvent) => e.stopPropagation()}
          className={cn(
            "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[popup-open]:opacity-100 [@media(hover:none)]:opacity-100",
            className,
          )}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation();
              openCreateIssue({ cloneFromIssueId: issueId });
            }}
          >
            Duplicate...
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation();
              setMoveOpen(true);
            }}
          >
            Move to team...
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <MoveIssuesDialog
        open={moveOpen}
        onOpenChange={setMoveOpen}
        issueIds={[issueId]}
        excludeTeamId={teamId}
      />
    </>
  );
}
