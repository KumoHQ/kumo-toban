"use client";

import { ChevronRight, Plus, Search, SlidersHorizontal, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/components/workspace-provider";
import { CREW_LABELS } from "@/lib/crew";
import { cn } from "@/lib/utils";
import { statusMarkKind, type WorkflowState } from "@/components/issues/issue-ads";
import { StatusMark } from "@/components/issues/status-mark";

/** A team without a single issue: the way an issue goes here, and what to do first. */
export function NoIssuesYet({
  team,
  workflowStates,
  onCreateIssue,
}: {
  team: { _id: string; name: string };
  workflowStates: WorkflowState[];
  onCreateIssue: () => void;
}) {
  const { slug, role } = useWorkspace();
  const isAdmin = role === "admin" || role === "owner";
  const steps = workflowStates.filter((s) => !["backlog", "canceled"].includes(statusMarkKind(s)));
  // More than this do not fit side by side, so they go below each other, as they do on a phone.
  const isRow = steps.length <= 6;

  return (
    <div className="@container flex flex-1 flex-col items-center justify-center px-5 py-12">
      <h2 className="text-center text-2xl leading-[31px] font-semibold">No issues yet</h2>
      <p className="mt-1.5 text-center text-sm leading-[22px] text-pretty text-muted-foreground">
        Each issue moves through these states. The state says who has it.
      </p>

      <ol className={cn("mt-8 flex flex-col", isRow && "@4xl:flex-row")}>
        {steps.map((state, i) => (
          <li
            key={state.name}
            className={cn(
              "relative flex items-center gap-3 pb-5 text-[13px] last:pb-0",
              isRow && "@4xl:w-35 @4xl:flex-col @4xl:gap-0 @4xl:pb-0 @4xl:text-center",
            )}
          >
            {i < steps.length - 1 && (
              <span aria-hidden className={cn("absolute bottom-1 left-[13.5px] h-3 w-px bg-input", isRow && "@4xl:top-3.5 @4xl:-right-3.5 @4xl:bottom-auto @4xl:left-auto @4xl:h-px @4xl:w-7")} />
            )}
            <StatusMark type={state.type} role={state.role} className="size-7 [&_[stroke-width]]:[stroke-width:1.1]" />
            <span className={cn("flex min-w-0 items-baseline gap-2", isRow && "@4xl:mt-2 @4xl:flex-col @4xl:items-center @4xl:gap-1")}>
              <span className="font-medium text-balance">{state.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{state.role ? CREW_LABELS[state.role] : "Nobody"}</span>
            </span>
          </li>
        ))}
      </ol>

      {role !== "viewer" && (
        <Button className="mt-9" onClick={onCreateIssue}>
          <Plus />
          New issue
        </Button>
      )}

      <div className="mt-9 w-full max-w-[520px] divide-y rounded-lg border">
        {isAdmin && (
          <>
            <Link href={`/${slug}/settings/members` as any} className={ROW}>
              <RowContent icon={Users} title="Invite people" hint={`Fill the roles on ${team.name}`} end={<ChevronRight className="size-4" />} />
            </Link>
            <Link href={`/${slug}/settings/teams/${team._id}/workflow` as any} className={ROW}>
              <RowContent
                icon={SlidersHorizontal}
                title="Change the states"
                hint="Rename them or choose who has each one"
                end={<ChevronRight className="size-4" />}
              />
            </Link>
          </>
        )}
        <button type="button" className={ROW} onClick={() => document.dispatchEvent(new CustomEvent("open-command-palette"))}>
          <RowContent
            icon={Search}
            title="Jump anywhere"
            hint="Search and run commands from the keyboard"
            end={<kbd className="rounded-sm bg-accent px-1.5 py-1 font-sans text-[11px] leading-none">⌘K</kbd>}
          />
        </button>
      </div>
    </div>
  );
}

const ROW =
  "flex min-h-14 w-full cursor-pointer items-center gap-3.5 px-4 py-2 text-left text-[13px] leading-[18px] text-muted-foreground first:rounded-t-lg last:rounded-b-lg hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";

function RowContent({ icon: Icon, title, hint, end }: { icon: LucideIcon; title: string; hint: string; end: ReactNode }) {
  return (
    <>
      <Icon aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-foreground">{title}</span>
        <span className="block">{hint}</span>
      </span>
      {end}
    </>
  );
}
