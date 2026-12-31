"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { ROLE_FIELDS, type Role } from "@kumo-toban/backend/convex/lib/roles";
import { useMutation, useQuery } from "convex/react";
import { ChevronRight, FileText, Flag, Layers, Loader2, Maximize2, Minimize2, Paperclip, RefreshCw, Tag, X } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { type CreateIssueOptions, useCreateIssue } from "@/components/create-issue-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Pick } from "@/components/ui/detail-field";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { CREW_LABELS, type Person, peopleById } from "@/lib/crew";
import { copyOf, firstThere, isRoleNeeded, type NewIssue, startingState } from "@/lib/new-issue";
import { cn, getErrorMessage } from "@/lib/utils";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { formatFileSize } from "@/components/issues/file-attachment-extension";
import { type Member, NOBODY, PeopleOptions } from "@/components/issues/handoff-strip";
import { DescriptionDraft } from "@/components/issues/issue-description-editor";
import { LabelOptions, PRIORITIES, TYPES } from "@/components/issues/issue-fields";
import { IssueTypeIcon, type IssueType, issueTypeConfig } from "@/components/issues/issue-type-icon";
import { type Priority, PriorityIcon, priorityConfig } from "@/components/issues/priority-icon";
import { StatusMark } from "@/components/issues/status-mark";
import { useAttachFile } from "@/components/issues/use-attach-file";

const PILL = "border-border bg-card px-2.5 text-[13px] font-medium hover:bg-accent [&>svg]:hidden";

/** What outlives the dialog, so closing it by accident loses nothing written. */
const BLANK = {
  title: "",
  description: "",
  files: [] as File[],
  teamId: undefined as string | undefined,
  createAnother: false,
  isLarge: false,
  /** Goes up when the text is replaced, so the description box reads it again. */
  round: 0,
};
type Kept = typeof BLANK;
type Text = Pick<Kept, "title" | "description" | "files">;

/** Opened with `openCreateIssue` of the CreateIssueProvider around it. */
export function CreateIssueDialog() {
  const { open, options, closeCreateIssue } = useCreateIssue();
  const [kept, setKept] = React.useState(BLANK);
  const latest = React.useRef(kept);
  latest.current = kept;
  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && closeCreateIssue()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "top-4 flex max-h-[calc(100dvh-2rem)] translate-y-0 flex-col gap-0 p-0 sm:top-[min(150px,12dvh)] sm:max-h-[calc(100dvh-min(150px,12dvh)-1rem)]",
          kept.isLarge ? "sm:max-w-[960px]" : "sm:max-w-[680px]",
        )}
      >
        <Starting options={options} kept={kept} latest={latest} keep={(changes) => setKept((k) => ({ ...k, ...changes }))} onClose={closeCreateIssue} />
      </DialogContent>
    </Dialog>
  );
}

type FormProps = {
  options: CreateIssueOptions;
  kept: Kept;
  /** `kept` as it is by the time an issue has been created. */
  latest: React.RefObject<Kept>;
  keep: (changes: Partial<Kept>) => void;
  onClose: () => void;
};

/** Waits for the issue being duplicated, and holds on to the options: they are cleared while the dialog fades out. */
function Starting(props: FormProps) {
  const [options] = React.useState(props.options);
  const original = useQuery(
    api.issues.getById,
    options?.cloneFromIssueId ? { issueId: options.cloneFromIssueId as Id<"issues"> } : "skip",
  );
  if (options?.cloneFromIssueId && !original) {
    return (
      <div className="flex flex-col gap-4 p-5" aria-busy="true">
        <DialogTitle className="sr-only">New issue</DialogTitle>
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  const values: NewIssue = original
    ? copyOf(original)
    : { projectId: options?.projectId as Id<"projects"> | undefined, status: options?.status };
  return <NewIssueForm {...props} options={options} initial={values} copyOf={original?.identifier} />;
}

function NewIssueForm({
  options,
  kept,
  latest,
  keep,
  onClose,
  initial,
  copyOf: copied,
}: FormProps & { initial: NewIssue; copyOf?: string }) {
  const { workspaceId, slug } = useWorkspace();
  const router = useRouter();
  const pageTeamId = useParams<{ teamId?: string }>().teamId;
  const parentIssueId = options?.parentIssueId as Id<"issues"> | undefined;

  const [values, setValues] = React.useState(initial);
  const latestValues = React.useRef(values);
  latestValues.current = values;
  const set = (changes: NewIssue) => setValues((v) => ({ ...v, ...changes }));
  const [templateId, setTemplateId] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  const titleRef = React.useRef<HTMLTextAreaElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const isOpen = React.useRef(true);
  React.useEffect(() => {
    isOpen.current = true;
    return () => void (isOpen.current = false);
  }, []);

  const teams = useQuery(api.teams.list, { workspaceId });
  const team = firstThere(teams, values.teamId, options?.teamId, pageTeamId, kept.teamId);
  const states = useQuery(api.workflows.listByTeam, team ? { teamId: team._id } : "skip");
  const state = startingState(states, values.status);
  const members = useQuery(api.members.list, { workspaceId });
  const people = peopleById(members);
  const labels = useQuery(api.labels.list, { workspaceId });
  const chosenLabels = labels?.filter((l) => values.labelIds?.includes(l._id)) ?? [];
  const projects = useQuery(api.projects.list, { workspaceId });
  const milestones = useQuery(api.projects.listMilestones, values.projectId ? { projectId: values.projectId } : "skip");
  const cycles = useQuery(api.cycles.list, { workspaceId });
  const templates = useQuery(api.issueTemplates.list, { workspaceId });
  const parent = useQuery(api.issues.getById, parentIssueId ? { issueId: parentIssueId } : "skip");

  const createIssue = useMutation(api.issues.create);
  const createChecklist = useMutation(api.checklists.create);
  const attachFile = useAttachFile();

  const type = values.type ?? "story";
  const priority = values.priority ?? "none";
  const canCreate = !!kept.title.trim() && !!team && !isSaving;

  function applyTemplate(id: string | null) {
    setTemplateId(id);
    const template = templates?.find((t) => t._id === id);
    if (!template) return;
    // Only what the template says; the rest stays as it was picked.
    set({
      type: template.type ?? values.type,
      priority: template.priority ?? values.priority,
      labelIds: template.labelIds?.length ? template.labelIds : values.labelIds,
      productLeadId: template.productLeadId ?? values.productLeadId,
      designerId: template.designerId ?? values.designerId,
      developerId: template.developerId ?? values.developerId,
      qaId: template.qaId ?? values.qaId,
    });
  }

  function addFiles(files: Iterable<File>) {
    keep({ files: [...kept.files, ...files] });
  }

  async function create() {
    if (!canCreate) return;
    const { title, description, files, createAnother } = kept;
    const text = { title, description, files };
    const send = async () => {
      const { issueId, identifier } = await createIssue({
        ...values,
        // What a template or the original has but the server refuses: a deleted or hidden label, another Project's milestone.
        labelIds: labels ? chosenLabels.map((l) => l._id) : values.labelIds,
        milestoneId: values.projectId && (!milestones || milestones.some((m) => m._id === values.milestoneId)) ? values.milestoneId : undefined,
        workspaceId,
        teamId: team._id,
        status: state?.name,
        type,
        priority,
        title: title.trim(),
        description: description || undefined,
        parentIssueId,
      });
      toast.success(`Created ${identifier}`, {
        action: { label: "Open", onClick: () => router.push(`/${slug}/issue/${identifier}` as any) },
      });
      void addExtras(issueId, identifier, files);
    };
    const write = ({ title, description, files }: Text) =>
      keep({ title, description, files, teamId: team._id, round: latest.current.round + 1 });
    /** Whether the boxes still hold `t`. They can be written in, or closed and opened again, while this is saving. */
    const holds = (t: Text) =>
      latest.current.title === t.title && latest.current.description === t.description && latest.current.files === t.files;

    setIsSaving(true);
    if (createAnother) {
      // Every field but the text stays, so a batch of similar issues is a title and Enter each.
      // Emptied now, not when it is saved: the next title may be half typed by then.
      write(BLANK);
      titleRef.current?.focus();
    }
    try {
      await send();
      if (!createAnother) {
        if (holds(text)) write(BLANK);
        if (isOpen.current) onClose();
      }
    } catch (error) {
      if (createAnother && !(isOpen.current && holds(BLANK) && latestValues.current === values)) {
        // The next issue has been started, be it only its Team, so this one can only be sent again from here.
        const report = (why: unknown) =>
          toast.error(`"${title.trim()}" was not created. ${getErrorMessage(why, "Something went wrong.")}`, {
            duration: Infinity,
            action: { label: "Try again", onClick: () => void send().catch(report) },
          });
        report(error);
      } else {
        if (createAnother) write(text);
        toast.error(getErrorMessage(error, "Failed to create issue"));
      }
    } finally {
      setIsSaving(false);
    }
  }

  /** The template's checklists and the files need the issue to be there first. */
  async function addExtras(issueId: Id<"issues">, identifier: string, files: File[]) {
    const checklists = templates?.find((t) => t._id === templateId)?.checklistItems ?? [];
    const jobs = [
      ...checklists.map(({ name, items }) =>
        createChecklist({ issueId, name, items: items.map((text) => ({ id: crypto.randomUUID(), text, completed: false })) }),
      ),
      ...files.map((file) => attachFile(issueId, file)),
    ];
    for (const result of await Promise.allSettled(jobs)) {
      if (result.status === "rejected") {
        toast.error(`${identifier} is missing something. ${getErrorMessage(result.reason, "An attachment or checklist could not be added.")}`);
      }
    }
  }

  return (
    <form
      ref={formRef}
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
      // Capture: the description box has its own use for both.
      onKeyDownCapture={(e) => {
        if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
        e.preventDefault();
        e.stopPropagation();
        void create();
      }}
      onPasteCapture={(e) => {
        if (!e.clipboardData.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        addFiles(e.clipboardData.files);
      }}
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDropCapture={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        addFiles(e.dataTransfer.files);
      }}
    >
      <header className="flex h-12 shrink-0 items-center gap-2 px-5">
        <Pick
          label="Team"
          size="sm"
          value={team?._id}
          options={(teams ?? []).map((t) => ({ value: t._id, label: t.name, hint: t.identifier }))}
          // A sub-issue is in its parent's team.
          disabled={!!parentIssueId}
          onChange={(v) => v && set({ teamId: v as Id<"teams"> })}
          className="min-w-0 border-border bg-card text-[13px] font-medium"
        />
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        <DialogTitle className="truncate text-[13px] leading-[18px] font-normal text-muted-foreground">
          {parentIssueId ? `New sub-issue of ${parent?.identifier ?? "…"}` : copied ? `Copy of ${copied}` : "New issue"}
        </DialogTitle>
        <div className="-mr-1.5 ml-auto flex shrink-0 items-center gap-0.5">
          {!!templates?.length && (
            <Pick
              label="Template"
              size="sm"
              value={templateId ?? undefined}
              empty="No template"
              unset="Template"
              options={templates.map((t) => ({ value: t._id, label: t.name, icon: <FileText className="text-muted-foreground" /> }))}
              onChange={applyTemplate}
              className="max-w-40 border-transparent text-[13px]"
            />
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={kept.isLarge ? "Make smaller" : "Make larger"}
            title={kept.isLarge ? "Make smaller" : "Make larger"}
            className="max-sm:hidden"
            onClick={() => keep({ isLarge: !kept.isLarge })}
          >
            {kept.isLarge ? <Minimize2 /> : <Maximize2 />}
          </Button>
          <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" title="Close" />}>
            <X />
          </DialogClose>
        </div>
      </header>

      <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pt-2 pb-5">
        <div className="flex flex-col gap-2">
          <textarea
            ref={titleRef}
            autoFocus
            rows={1}
            value={kept.title}
            onChange={(e) => keep({ title: e.target.value.replace(/\n/g, " ") })}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (!e.repeat) formRef.current?.requestSubmit();
            }}
            aria-label="Title"
            placeholder="Issue title"
            className="field-sizing-content w-full resize-none bg-transparent text-lg leading-6 font-semibold tracking-tight outline-none placeholder:text-muted-foreground"
          />
          <DescriptionDraft
            key={kept.round}
            content={kept.description}
            onChange={(description) => keep({ description })}
            className={cn("[&_.tiptap]:min-h-11", kept.isLarge && "sm:[&_.tiptap]:min-h-60")}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Pick
            label="Status"
            size="sm"
            value={state?.name}
            unset="Status"
            options={(states ?? []).map((s) => ({ value: s.name, label: s.name, icon: <StatusMark type={s.type} role={s.role} /> }))}
            onChange={(v) => v && set({ status: v })}
            className={PILL}
          />
          <Pick
            label="Priority"
            size="sm"
            value={priority}
            options={PRIORITIES.map((p) => ({ value: p, label: priorityConfig[p].label, icon: <PriorityIcon priority={p} /> }))}
            onChange={(v) => v && set({ priority: v as Priority })}
            className={cn(PILL, priority === "none" && "font-normal text-muted-foreground")}
          />
          <Pick
            label="Type"
            size="sm"
            value={type}
            options={TYPES.map((t) => ({ value: t, label: issueTypeConfig[t].label, icon: <IssueTypeIcon type={t} /> }))}
            onChange={(v) => v && set({ type: v as IssueType })}
            className={PILL}
          />
          <Pick
            label="Cycle"
            size="sm"
            value={values.cycleId}
            empty="No cycle"
            unset={<><RefreshCw /> Cycle</>}
            options={(cycles ?? [])
              .filter((c) => c.status === "active" || c.status === "draft" || c._id === values.cycleId)
              .map((c) => ({ value: c._id, label: c.name, hint: c.status, icon: <RefreshCw className="text-muted-foreground" /> }))}
            onChange={(v) => set({ cycleId: (v ?? undefined) as Id<"cycles"> | undefined })}
            className={cn(PILL, !values.cycleId && "font-normal")}
          />
          <Pick
            label="Project"
            size="sm"
            value={values.projectId}
            empty="No project"
            unset={<><Layers /> Project</>}
            options={(projects ?? []).map((p) => ({
              value: p._id,
              label: p.name,
              icon: <Layers className="text-muted-foreground" style={{ color: p.color }} />,
            }))}
            // A milestone belongs to its project, so it goes when the project does.
            onChange={(v) => set({ projectId: (v ?? undefined) as Id<"projects"> | undefined, milestoneId: undefined })}
            className={cn(PILL, "max-w-full", !values.projectId && "font-normal")}
          />
          {values.projectId && !!milestones?.length && (
            <Pick
              label="Milestone"
              size="sm"
              value={values.milestoneId}
              empty="No milestone"
              unset={<><Flag /> Milestone</>}
              options={milestones.map((m) => ({ value: m._id, label: m.name, icon: <Flag className="text-muted-foreground" /> }))}
              onChange={(v) => set({ milestoneId: (v ?? undefined) as Id<"milestones"> | undefined })}
              className={cn(PILL, "max-w-full", !values.milestoneId && "font-normal")}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Labels: ${chosenLabels.map((l) => l.name).join(", ") || "none"}`}
                  className={cn("gap-2 text-[13px] [&_svg]:size-4!", !chosenLabels.length && "font-normal text-muted-foreground")}
                />
              }
            >
              {chosenLabels.length ? (
                chosenLabels.map((l) => (
                  <span key={l._id} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ backgroundColor: l.color }} />
                    {chosenLabels.length <= 2 && l.name}
                  </span>
                ))
              ) : (
                <Tag />
              )}
              {chosenLabels.length !== 1 && chosenLabels.length !== 2 && (chosenLabels.length ? `${chosenLabels.length} labels` : "Label")}
            </DropdownMenuTrigger>
            <LabelOptions
              labels={labels}
              ids={values.labelIds ?? []}
              onToggle={(id, checked) =>
                setValues((v) => ({ ...v, labelIds: checked ? [...(v.labelIds ?? []), id] : v.labelIds?.filter((l) => l !== id) }))
              }
            />
          </DropdownMenu>
          <DatePicker
            label="Due"
            value={values.dueDate ? new Date(values.dueDate) : undefined}
            onChange={(d) => set({ dueDate: d?.getTime() })}
            placeholder="Due"
            className={cn("h-7 gap-2 rounded-sm border-border bg-card text-[13px]", values.dueDate && "font-medium")}
          />
        </div>

        <div role="group" aria-labelledby="new-issue-crew" className="flex flex-col gap-2">
          <h3 id="new-issue-crew" className="text-[13px] leading-[18px] font-semibold">
            Crew
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ROLE_FIELDS.map(([role, field]) => {
              const userId = values[field];
              return (
                <CrewSlot
                  key={role}
                  role={role}
                  person={userId ? (people.get(userId) ?? { _id: userId }) : null}
                  isNeeded={isRoleNeeded(states, role)}
                  members={members}
                  onChange={(id) => set({ [field]: id })}
                />
              );
            })}
          </div>
        </div>

        {kept.files.length > 0 && (
          <ul aria-label="Files to attach" className="flex flex-wrap gap-2">
            {kept.files.map((file, i) => (
              <li key={i} className="flex h-7 max-w-full items-center gap-2 rounded-sm bg-muted pr-0.5 pl-2.5 text-[13px]">
                <span className="truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(file.size)}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove ${file.name}`}
                  title="Remove"
                  onClick={() => keep({ files: kept.files.filter((f) => f !== file) })}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="flex h-14 shrink-0 items-center gap-3 border-t px-5">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Attach files"
          title="Attach files"
          className="-ml-1.5"
          onClick={() => fileRef.current?.click()}
        >
          <Paperclip />
        </Button>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            addFiles(e.target.files ?? []);
            e.target.value = "";
          }}
        />
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-[13px] text-muted-foreground">
          <Checkbox aria-label="Create another" checked={kept.createAnother} onCheckedChange={(createAnother) => keep({ createAnother })} />
          Create another
        </label>
        <Button type="submit" disabled={!canCreate} title="Create issue (⌘Enter)">
          {isSaving && <Loader2 className="animate-spin" />}
          Create issue
        </Button>
      </footer>
    </form>
  );
}

function CrewSlot({
  role,
  person,
  isNeeded,
  members,
  onChange,
}: {
  role: Role;
  person: Person | null;
  isNeeded: boolean;
  members?: Member[];
  onChange: (userId: Id<"users"> | undefined) => void;
}) {
  const text = person ? (person.name ?? "Unknown") : isNeeded ? "Add" : "Not needed";
  return (
    <Select
      value={person?._id ?? NOBODY}
      onValueChange={(v) => onChange(v === NOBODY || v === null ? undefined : (v as Id<"users">))}
    >
      <SelectPrimitive.Trigger
        aria-label={`${CREW_LABELS[role]}: ${text}`}
        title={isNeeded ? undefined : `No status in this team is for ${CREW_LABELS[role]}`}
        className="flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg border bg-card p-2.5 text-left text-xs text-muted-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {CREW_LABELS[role]}
        <span className="flex min-w-0 max-w-full items-center gap-1.5">
          <PersonAvatar person={person} solid />
          <span className={cn("truncate text-[13px] leading-[18px]", person && "text-foreground")}>{text}</span>
        </span>
      </SelectPrimitive.Trigger>
      <PeopleOptions members={members} />
    </Select>
  );
}
