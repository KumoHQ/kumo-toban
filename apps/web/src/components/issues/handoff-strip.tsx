"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { statesByTeam, teamLeft } from "@kumo-toban/backend/convex/lib/pastStates";
import { ROLE_FIELDS, type Role } from "@kumo-toban/backend/convex/lib/roles";
import { useQuery } from "convex/react";
import { ArrowRight } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem } from "@/components/ui/select";
import { useWorkspace } from "@/components/workspace-provider";
import { CREW_LABELS, type Person } from "@/lib/crew";
import { type HandoffStep, handoffSteps, stageText } from "@/lib/handoff";
import { cn } from "@/lib/utils";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { handoffCell, HandoffCellContent } from "@/components/issues/handoff-cell";
import { useHandoffs } from "@/components/issues/use-handoffs";
import { type IssueDetail, useUpdateIssue } from "@/components/issues/use-update-issue";

/** The value PeopleOptions gives "Nobody". */
export const NOBODY = "__nobody";

export type Member = { userId: string; user?: Person | null };

/** Who a Role can go to: nobody, or any member. */
export function PeopleOptions({ members }: { members?: Member[] }) {
  return (
    <SelectContent align="start" alignItemWithTrigger={false} className="w-56">
      <SelectItem value={NOBODY} label="Nobody">
        <PersonAvatar person={null} />
        Nobody
      </SelectItem>
      {members?.map((m) => (
        <SelectItem key={m.userId} value={m.userId} label={m.user?.name ?? "Unknown"}>
          <PersonAvatar person={m.user ?? { _id: m.userId }} />
          {m.user?.name ?? "Unknown"}
        </SelectItem>
      ))}
    </SelectContent>
  );
}

/** The Workflow states of the issue's Team and of every Team it has been in. */
export function useStatesByTeam(issue: IssueDetail, activities: { type: string; oldValue?: string; fromTeamId?: string }[] | undefined) {
  const { workspaceId } = useWorkspace();
  const teams = useQuery(api.teams.list, { workspaceId });
  const past = new Set((activities ?? []).flatMap((a) => (a.type === "moved" ? [teamLeft(a)] : [])));
  const relevant = teams?.filter((t) => t._id === issue.teamId || past.has(t._id) || past.has(t.name));
  const states = useQuery(api.workflows.listByTeams, activities && relevant ? { teamIds: relevant.map((t) => t._id) } : "skip");
  if (!relevant || !states) return null;
  return {
    team: issue.teamId as string,
    statesByTeam: statesByTeam(relevant.map((t) => ({ ...t, states: states.find((s) => s.teamId === t._id)?.states ?? [] }))),
  };
}

/** Lead, Design, Dev, QA: who had the issue, who has it and who gets it next. Pick a cell to change the person. */
export function HandoffStrip({ issue }: { issue: IssueDetail }) {
  const { workspaceId } = useWorkspace();
  const activities = useQuery(api.activities.listByIssue, { issueId: issue._id });
  const members = useQuery(api.members.list, { workspaceId });
  const teamStates = useStatesByTeam(issue, activities);
  const update = useUpdateIssue(issue._id);

  // Until its History is in, the cells show the people and leave the third line empty.
  const steps = activities && teamStates && handoffSteps({ issue, activities, ...teamStates });
  const state = teamStates?.statesByTeam.get(teamStates.team)?.find((s) => s.name === issue.status);
  const isFinished = state?.type === "completed" || state?.type === "cancelled";

  return (
    <div role="group" aria-label="Who has this issue" className="@container">
      <div className="grid grid-cols-2 gap-0.5 rounded-lg border p-0.5 @md:grid-cols-4">
        {ROLE_FIELDS.map(([role, field]) => (
          <HandoffCell
            key={role}
            role={role}
            person={issue[role] as Person | null}
            step={steps?.find((s) => s.role === role)}
            isFinished={isFinished}
            members={members}
            onChange={(userId) => update({ [field]: userId })}
          />
        ))}
      </div>
    </div>
  );
}

function HandoffCell({
  role,
  person,
  step,
  isFinished,
  members,
  onChange,
}: {
  role: Role;
  person: Person | null;
  step?: HandoffStep;
  isFinished: boolean;
  members?: Member[];
  onChange: (userId: Id<"users"> | null) => void;
}) {
  const hasIt = step?.stage === "now";
  const name = person ? (person.name ?? "Unknown") : "Nobody";
  const text = step && stageText(step, isFinished);

  return (
    <Select
      value={person?._id ?? NOBODY}
      onValueChange={(value) => onChange(value === NOBODY || value === null ? null : (value as Id<"users">))}
    >
      <SelectPrimitive.Trigger
        aria-label={`${CREW_LABELS[role]}: ${name}${text ? `. ${text}` : ""}`}
        title={`${name}. Click to change`}
        className={cn(
          handoffCell(hasIt),
          "cursor-pointer hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          hasIt && "hover:bg-selected-hovered",
        )}
      >
        <HandoffCellContent role={role} person={person} stage={step?.stage} text={text} />
      </SelectPrimitive.Trigger>
      <PeopleOptions members={members} />
    </Select>
  );
}

/** Moves the issue to the state that passes it on, and says who has it then. Nothing once the issue is finished. */
export function HandOnButton({ issue, className }: { issue: IssueDetail; className?: string }) {
  const { next } = useHandoffs(issue);
  const [isMoving, setIsMoving] = React.useState(false);

  async function handOn() {
    if (!next || isMoving) return;
    setIsMoving(true);
    await next.run();
    setIsMoving(false);
  }

  if (!next) return null;
  const who = next.person && (next.person.name ?? "they");
  return (
    <Button
      data-hand-on={issue._id} // for the H key
      onClick={handOn}
      disabled={isMoving}
      title={`Moves it to ${next.state.name}${who ? `, so ${who} has it` : ""} (H)`}
      className={className}
    >
      <ArrowRight />
      {next.label}
    </Button>
  );
}
