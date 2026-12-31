"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { SectionHeading } from "@/components/issues/section-heading";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, PickField, VALUE } from "@/components/ui/detail-field";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ProgressBar } from "@/components/ui/progress-bar";
import { useWorkspace } from "@/components/workspace-provider";
import { daysBetween, shortDate } from "@/lib/date-utils";
import { PROJECT_STATUSES, type ProjectStatus } from "@/lib/projects";
import { cn, getErrorMessage } from "@/lib/utils";
import type { Project } from "@/components/projects/project-overview";
import { ProjectStatusMark } from "@/components/projects/project-status-mark";

/** The project's fields, how far it is, and who is on it. Plain text for whoever can't change them. */
export function ProjectDetails({ project, teams, canEdit }: { project: Project; teams: string[]; canEdit: boolean }) {
  const { total, completed, inProgress } = project.issueStats;
  return (
    <>
      <div className="@container text-[13px]">
        <div className="grid gap-x-8 @md:grid-cols-2">
          {canEdit ? <Fields project={project} /> : <PlainFields project={project} />}
          {teams.length > 0 && <Field label={teams.length === 1 ? "Team" : "Teams"}>{teams.join(", ")}</Field>}
        </div>
      </div>
      {total > 0 && (
        <section className="lg:border-t lg:pt-5">
          <SectionHeading title="Progress" count={`${completed} of ${total}`} />
          <ProgressBar done={completed} started={inProgress} total={total} className="mt-1 h-2" />
          <ul className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <Key colour="bg-(--success)">{completed} done</Key>
            <Key colour="bg-(--information)">{inProgress} in progress</Key>
            <Key colour="bg-border">{total - completed - inProgress} to do</Key>
          </ul>
        </section>
      )}
      <People projectId={project._id} canEdit={canEdit} />
    </>
  );
}

function Key({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2 rounded-[2px]", colour)} />
      {children}
    </li>
  );
}

function startLabel(startDate: number | undefined): string {
  if (startDate === undefined) return "Start";
  return daysBetween(Date.now(), startDate) > 0 ? "Starts" : "Started";
}

function isPastTarget({ targetDate, status }: Project): boolean {
  return targetDate !== undefined && status !== "completed" && status !== "cancelled" && daysBetween(Date.now(), targetDate) < 0;
}

function Fields({ project }: { project: Project }) {
  const { workspaceId } = useWorkspace();
  const members = useQuery(api.members.list, { workspaceId });
  const mutate = useMutation(api.projects.update);

  async function update(fields: Omit<FunctionArgs<typeof api.projects.update>, "projectId">) {
    try {
      await mutate({ projectId: project._id, ...fields });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to update the project"));
    }
  }

  return (
    <>
      <PickField
        label="Status"
        value={project.status}
        options={Object.entries(PROJECT_STATUSES).map(([value, label]) => ({
          value,
          label,
          icon: <ProjectStatusMark status={value as ProjectStatus} />,
        }))}
        onChange={(v) => v && update({ status: v as ProjectStatus })}
      />
      <PickField
        label="Lead"
        value={project.leadId}
        empty="No lead"
        options={(members ?? []).map((m) => ({
          value: m.userId,
          label: m.user?.name ?? m.user?.email ?? "Unknown",
          icon: <PersonAvatar person={m.user} solid />,
        }))}
        onChange={(v) => update({ leadId: v as Id<"users"> | null })}
      />
      <Field label={startLabel(project.startDate)}>
        <DatePicker
          label={startLabel(project.startDate)}
          value={project.startDate ? new Date(project.startDate) : undefined}
          onChange={(d) => update({ startDate: d?.getTime() ?? null })}
          placeholder="No date"
          className={cn(VALUE, "gap-2")}
        />
      </Field>
      <Field label="Target">
        <DatePicker
          label="Target"
          value={project.targetDate ? new Date(project.targetDate) : undefined}
          onChange={(d) => update({ targetDate: d?.getTime() ?? null })}
          placeholder="No date"
          className={cn(VALUE, "gap-2", isPastTarget(project) && "text-destructive")}
        />
      </Field>
    </>
  );
}

function PlainFields({ project }: { project: Project }) {
  const { status, lead, startDate, targetDate } = project;
  return (
    <>
      <Field label="Status">
        <span className="flex items-center gap-2">
          <ProjectStatusMark status={status} />
          {PROJECT_STATUSES[status]}
        </span>
      </Field>
      <Field label="Lead">
        <span className="flex items-center gap-2">
          <PersonAvatar person={lead} solid />
          {lead ? (lead.name ?? lead.email) : "No lead"}
        </span>
      </Field>
      {startDate !== undefined && <Field label={startLabel(startDate)}>{shortDate(startDate)}</Field>}
      {targetDate !== undefined && (
        <Field label="Target">
          <span className={cn(isPastTarget(project) && "text-destructive")}>{shortDate(targetDate)}</span>
        </Field>
      )}
    </>
  );
}

function People({ projectId, canEdit }: { projectId: Id<"projects">; canEdit: boolean }) {
  const { workspaceId } = useWorkspace();
  const people = useQuery(api.projects.listMembers, { projectId });
  const members = useQuery(api.members.list, canEdit ? { workspaceId } : "skip");
  const add = useMutation(api.projects.addMember);
  const remove = useMutation(api.projects.removeMember);
  if (!people || (people.length === 0 && !canEdit)) return null;
  const others = (members ?? []).filter((m) => !people.some((p) => p.userId === m.userId));

  async function change(mutation: typeof add | typeof remove, userId: Id<"users">) {
    try {
      await mutation({ projectId, userId });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to change who is on the project"));
    }
  }

  return (
    <section className="lg:border-t lg:pt-5">
      <SectionHeading title="People">
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Add people" title="Add people" />}>
              <Plus />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-56 overflow-y-auto">
              {others.length === 0 && <p className="px-1.5 py-1 text-sm text-muted-foreground">Everyone in this workspace is on it.</p>}
              {others.map((m) => (
                <DropdownMenuItem key={m.userId} closeOnClick={false} onClick={() => change(add, m.userId)}>
                  <PersonAvatar person={m.user} solid />
                  <span className="truncate">{m.user?.name ?? m.user?.email ?? "Unknown"}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </SectionHeading>
      {people.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Nobody yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 text-[13px] sm:grid-cols-3 lg:grid-cols-1">
          {people.map(({ userId, user }) => {
            const name = user?.name ?? user?.email ?? "Unknown";
            return (
              <li key={userId} className="group/person flex h-[34px] min-w-0 items-center gap-2.5">
                <PersonAvatar person={user} />
                <span className="truncate">{name}</span>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${name}`}
                    title="Remove from the project"
                    onClick={() => change(remove, userId)}
                    className="ml-auto text-muted-foreground opacity-0 group-hover/person:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    <X />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
