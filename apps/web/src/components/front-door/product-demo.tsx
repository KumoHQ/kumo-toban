"use client";

import { ROLES } from "@kumo-toban/backend/convex/lib/roles";
import { ArrowRight, ChevronDown, RotateCcw, Undo2 } from "lucide-react";
import * as React from "react";
import { CrewStrip } from "@/components/issues/crew-strip";
import { handoffCell, HandoffCellContent } from "@/components/issues/handoff-cell";
import { inListOrder } from "@/components/issues/issue-ads";
import { PriorityIcon } from "@/components/issues/priority-icon";
import { StatusBadge } from "@/components/issues/status-badge";
import { StatusMark } from "@/components/issues/status-mark";
import { Button } from "@/components/ui/button";
import { CREW_LABELS, type Person } from "@/lib/crew";
import { DEMO_ISSUES, DEMO_STATES, demoCrew, type DemoIssue, demoStory, holderIn } from "@/lib/demo-issues";
import { nextHandoff, previousHandoff } from "@/lib/handoff";
import { cn } from "@/lib/utils";

const STAGES = { now: "Has it now", past: "Done", next: "Next", waiting: "Not yet" };

export const stageText = (stage: keyof typeof STAGES, person: Person | null) => (person || stage === "now" ? STAGES[stage] : "Not needed");

export function useProductDemo() {
  const [issues, setIssues] = React.useState(DEMO_ISSUES);
  const [openId, setOpenId] = React.useState("APP-52");
  return {
    issues,
    open: issues.find((i) => i.id === openId)!,
    setOpenId,
    moveTo: (status: string) => setIssues(issues.map((i) => (i.id === openId ? { ...i, status } : i))),
  };
}

/** A team's list with one issue open beside it. The issue can be handed on, and both sides follow. */
export function ProductDemo({ demo: { issues, open, setOpenId, moveTo }, className }: { demo: ReturnType<typeof useProductDemo>; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl bg-background text-[13px] shadow-overflow lg:grid lg:grid-cols-[minmax(0,13fr)_minmax(0,12fr)]", className)}>
      <div className="max-lg:border-b lg:border-r">
        <div className="flex h-[52px] items-center border-b px-5 text-lg font-semibold tracking-tight">Mobile app</div>
        {inListOrder(DEMO_STATES).map((state) => {
          const inState = issues.filter((i) => i.status === state.name);
          if (inState.length === 0) return null;
          return (
            <section key={state.name} aria-label={state.name}>
              <div className="flex h-[34px] items-center gap-2.5 border-b bg-muted pl-3">
                <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
                <StatusMark type={state.type} role={state.role} />
                <span className="font-semibold">{state.name}</span>
                <span className="text-muted-foreground tabular-nums">{inState.length}</span>
              </div>
              {inState.map((issue) => (
                <Row key={issue.id} issue={issue} state={state} isOpen={issue.id === open.id} onOpen={() => setOpenId(issue.id)} />
              ))}
            </section>
          );
        })}
      </div>
      <OpenIssue issue={open} onMove={moveTo} />
    </div>
  );
}

function Row({ issue, state, isOpen, onOpen }: { issue: DemoIssue; state: (typeof DEMO_STATES)[number]; isOpen: boolean; onOpen: () => void }) {
  return (
    <div className={cn("relative flex h-9 items-center gap-2.5 border-b pr-5 pl-[38px] hover:bg-accent max-sm:pr-3 max-sm:pl-3", isOpen && "bg-accent")}>
      <PriorityIcon priority={issue.priority} />
      <span className="w-14 shrink-0 text-xs text-muted-foreground tabular-nums max-sm:hidden">{issue.id}</span>
      <StatusMark type={state.type} role={state.role} />
      <button
        type="button"
        aria-current={isOpen || undefined}
        onClick={onOpen}
        // Covers the row, so all of it can be pressed.
        className="min-w-0 flex-1 cursor-pointer truncate text-left font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
      >
        {issue.title}
      </button>
      <CrewStrip crew={demoCrew(issue)} />
    </div>
  );
}

function OpenIssue({ issue, onMove }: { issue: DemoIssue; onMove: (status: string) => void }) {
  const { crew, stageOf, changes } = demoStory(issue);
  const state = DEMO_STATES.find((s) => s.name === issue.status)!;
  const next = nextHandoff(DEMO_STATES, issue.status);
  const back = previousHandoff(DEMO_STATES, issue.status);
  const isFinished = state.type === "completed";
  const holder = holderIn(crew);

  return (
    <section aria-label={`${issue.id}: ${issue.title}`} className="@container flex min-w-0 flex-col">
      <div className="flex h-[52px] items-center gap-3 border-b px-5 text-muted-foreground">
        <span className="tabular-nums">{issue.id}</span>
        <StatusBadge name={state.name} type={state.type} role={state.role} />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h2 className="text-xl leading-[27px] font-semibold tracking-[-0.015em] text-balance">{issue.title}</h2>
        <div className="mt-4 grid grid-cols-2 gap-0.5 rounded-lg border p-0.5 @md:grid-cols-4">
          {ROLES.map((role) => {
            const stage = stageOf.get(role)!;
            const person = crew.slots.find((s) => s.role === role)!.person;
            return (
              <div key={role} className={handoffCell(stage === "now")}>
                <HandoffCellContent role={role} person={person} stage={stage} text={stageText(stage, person)} />
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {next ? (
            <Button onClick={() => onMove(next.name)}>
              <ArrowRight />
              {next.role ? `Hand to ${CREW_LABELS[next.role]}` : `Move to ${next.name}`}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => onMove(DEMO_ISSUES[1]!.status)}>
              <RotateCcw />
              Start again
            </Button>
          )}
          {back?.role && !isFinished && (
            <Button variant="ghost" onClick={() => onMove(back.name)}>
              <Undo2 />
              Hand back to {CREW_LABELS[back.role]}
            </Button>
          )}
        </div>
        <p role="status" className="sr-only">
          {holder ? `${holder.name} has it now` : `Nobody has it: it is ${state.name}`}
        </p>
        <h3 className="mt-6 text-sm font-semibold">Activity</h3>
        <ul className="mt-1.5 min-h-[110px]">
          {changes.map((change) => (
            <li key={change.id} className="flex gap-3 py-1 leading-[18px] text-muted-foreground motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1">
              <span aria-hidden className="flex h-[18px] w-6 shrink-0 items-center justify-center">
                {change.state ? <StatusMark type={change.state.type} role={change.state.role} className="size-3.5" /> : <ArrowRight className="size-3.5" />}
              </span>
              <span className="min-w-0">
                {change.actor} {change.text}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
