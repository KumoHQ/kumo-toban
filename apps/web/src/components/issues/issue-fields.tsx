"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { Flag, Layers, Plus, RefreshCw } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, PickField, VALUE } from "@/components/ui/detail-field";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/components/workspace-provider";
import { formatRelativeDate } from "@/lib/date-utils";
import { cn } from "@/lib/utils";
import { IssueTypeIcon, type IssueType, issueTypeConfig } from "@/components/issues/issue-type-icon";
import { type IssueLabel, LabelChip } from "@/components/issues/label-chip";
import { type Priority, PriorityIcon, priorityConfig } from "@/components/issues/priority-icon";
import { StatusMark } from "@/components/issues/status-mark";
import { type IssueDetail, useUpdateIssue } from "@/components/issues/use-update-issue";

export const PRIORITIES: Priority[] = ["urgent", "high", "medium", "low", "none"];
export const TYPES: IssueType[] = ["story", "bug", "enhancement", "task"];

/**
 * An issue's fields: two columns where there is room, one in a narrow rail.
 * `compact` keeps the lesser ones back until they are set or asked for.
 */
export function IssueFields({ issue, compact }: { issue: IssueDetail; compact?: boolean }) {
  const { workspaceId } = useWorkspace();
  const states = useQuery(api.workflows.listByTeam, { teamId: issue.teamId });
  const projects = useQuery(api.projects.list, { workspaceId });
  const milestones = useQuery(api.projects.listMilestones, issue.projectId ? { projectId: issue.projectId } : "skip");
  const cycles = useQuery(api.cycles.list, { workspaceId });
  const teamIssues = useQuery(api.issues.list, { workspaceId, teamId: issue.teamId });
  const update = useUpdateIssue(issue._id);
  const [showAll, setShowAll] = React.useState(!compact);

  const type = issue.type ?? "story";
  const due = issue.dueDate ? formatRelativeDate(issue.dueDate) : null;
  const isFinished = states?.some((s) => s.name === issue.status && (s.type === "completed" || s.type === "cancelled"));

  return (
    <div className="@container text-[13px]">
      <div className="grid gap-x-8 @md:grid-cols-2">
        <PickField
          label="Status"
          value={issue.status}
          options={(states ?? []).map((s) => ({ value: s.name, label: s.name, icon: <StatusMark type={s.type} role={s.role} /> }))}
          onChange={(v) => v && update({ status: v })}
        />
        <PickField
          label="Priority"
          value={issue.priority}
          options={PRIORITIES.map((p) => ({ value: p, label: priorityConfig[p].label, icon: <PriorityIcon priority={p} /> }))}
          onChange={(v) => v && update({ priority: v as Priority })}
        />
        <Field label="Due">
          <DatePicker
            label="Due"
            value={issue.dueDate ? new Date(issue.dueDate) : undefined}
            onChange={(d) => update({ dueDate: d?.getTime() ?? null })}
            placeholder="No date"
            className={cn(VALUE, "gap-2", due?.overdue && !isFinished && "text-destructive")}
          />
        </Field>
        <PickField
          label="Cycle"
          value={issue.cycleId}
          empty="No cycle"
          options={(cycles ?? [])
            .filter((c) => c.status === "active" || c.status === "draft" || c._id === issue.cycleId)
            .map((c) => ({ value: c._id, label: c.name, hint: c.status, icon: <RefreshCw className="text-muted-foreground" /> }))}
          onChange={(v) => update({ cycleId: v as Id<"cycles"> | null })}
        />
        <PickField
          label="Project"
          value={issue.projectId}
          empty="No project"
          options={(projects ?? []).map((p) => ({
            value: p._id,
            label: p.name,
            icon: <Layers className="text-muted-foreground" style={{ color: p.color }} />,
          }))}
          // A milestone belongs to its project, so it goes when the project does.
          onChange={(v) => update({ projectId: v as Id<"projects"> | null, milestoneId: null })}
        />
        <LabelsField issue={issue} onChange={(labelIds) => update({ labelIds })} />

        {issue.projectId && (issue.milestoneId || (showAll && !!milestones?.length)) && (
          <PickField
            label="Milestone"
            value={issue.milestoneId}
            empty="No milestone"
            options={(milestones ?? []).map((m) => ({ value: m._id, label: m.name, icon: <Flag className="text-muted-foreground" /> }))}
            onChange={(v) => update({ milestoneId: v as Id<"milestones"> | null })}
          />
        )}
        {(showAll || issue.estimate !== undefined) && (
          <EstimateField key={issue.estimate} estimate={issue.estimate} onChange={(estimate) => update({ estimate })} />
        )}
        {(showAll || type !== "story") && (
          <PickField
            label="Type"
            value={type}
            options={TYPES.map((t) => ({ value: t, label: issueTypeConfig[t].label, icon: <IssueTypeIcon type={t} /> }))}
            onChange={(v) => v && update({ type: v as IssueType })}
          />
        )}
        {(showAll || issue.parentIssueId) && (
          <PickField
            label="Parent"
            value={issue.parentIssueId}
            empty="No parent"
            // One level only: an issue with sub-issues can't become one.
            disabled={issue.subIssueCount > 0}
            options={(teamIssues ?? [])
              .filter((i) => i._id === issue.parentIssueId || (i._id !== issue._id && !i.parentIssueId))
              .map((i) => ({ value: i._id, label: `${i.identifier} ${i.title}` }))}
            onChange={(v) => update({ parentIssueId: v as Id<"issues"> | null })}
          />
        )}
        {(showAll || issue.startDate) && (
          <Field label="Start">
            <DatePicker
              label="Start"
              value={issue.startDate ? new Date(issue.startDate) : undefined}
              onChange={(d) => update({ startDate: d?.getTime() ?? null })}
              placeholder="No date"
              className={cn(VALUE, "gap-2")}
            />
          </Field>
        )}
        {showAll && (
          <Field label="Created">
            {new Date(issue._creationTime).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
          </Field>
        )}
      </div>
      {!showAll && (
        <Button variant="ghost" size="sm" className="-mx-[9px] mt-0.5 px-2 font-normal" onClick={() => setShowAll(true)}>
          All fields
        </Button>
      )}
    </div>
  );
}

function EstimateField({ estimate, onChange }: { estimate: number | undefined; onChange: (estimate: number | null) => void }) {
  return (
    <Field label="Estimate">
      <span className="flex items-center gap-1.5">
        <input
          type="number"
          min={0}
          defaultValue={estimate}
          placeholder="None"
          aria-label="Estimate in points"
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          // On leaving the field, so typing "13" is one change in the History, not two.
          onBlur={(e) => {
            const next = e.target.value === "" ? null : Number(e.target.value);
            if (next !== (estimate ?? null)) onChange(next);
          }}
          className="-mx-2 h-7 w-16 rounded-sm bg-transparent px-2 outline-none [appearance:textfield] placeholder:text-muted-foreground hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring [&::-webkit-inner-spin-button]:appearance-none"
        />
        {estimate !== undefined && <span>{estimate === 1 ? "point" : "points"}</span>}
      </span>
    </Field>
  );
}

type LabelRow = IssueLabel & { _id: Id<"labels"> };

/** The workspace's labels, ticked where `ids` has them. */
export function LabelOptions({
  labels,
  ids,
  onToggle,
}: {
  labels: LabelRow[] | undefined;
  ids: Id<"labels">[];
  onToggle: (labelId: Id<"labels">, checked: boolean) => void;
}) {
  return (
    <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
      {labels?.length === 0 && <p className="px-1.5 py-1 text-muted-foreground">No labels in this workspace yet.</p>}
      {labels?.map((l) => (
        <DropdownMenuCheckboxItem
          key={l._id}
          checked={ids.includes(l._id)}
          closeOnClick={false}
          onCheckedChange={(checked) => onToggle(l._id, checked)}
        >
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: l.color }} />
          <span className="truncate">{l.name}</span>
        </DropdownMenuCheckboxItem>
      ))}
    </DropdownMenuContent>
  );
}

function LabelsField({ issue, onChange }: { issue: IssueDetail; onChange: (labelIds: Id<"labels">[]) => Promise<unknown> }) {
  const { workspaceId } = useWorkspace();
  const all = useQuery(api.labels.list, { workspaceId });
  const labels = issue.labels as LabelRow[];
  // Each save replaces the whole set, so a second tick must build on the first before it is saved.
  const [saving, setSaving] = React.useState<Id<"labels">[] | null>(null);
  const ids = saving ?? labels.map((l) => l._id);

  async function toggle(labelId: Id<"labels">, checked: boolean) {
    const next = checked ? [...ids, labelId] : ids.filter((id) => id !== labelId);
    setSaving(next);
    await onChange(next);
    setSaving((current) => (current === next ? null : current));
  }

  return (
    <Field label="Labels">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              aria-label={`Labels: ${labels.map((l) => l.name).join(", ") || "none"}`}
              className={cn(VALUE, "h-auto min-h-7 flex-wrap justify-start gap-1 py-1")}
            />
          }
        >
          {labels.length > 0 ? (
            labels.map((l) => <LabelChip key={l._id} label={l} />)
          ) : (
            <>
              <Plus /> Add
            </>
          )}
        </DropdownMenuTrigger>
        <LabelOptions labels={all} ids={ids} onToggle={toggle} />
      </DropdownMenu>
    </Field>
  );
}
