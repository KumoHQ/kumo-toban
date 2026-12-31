"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import type { Role } from "@kumo-toban/backend/convex/lib/roles";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CirclePlay, GripVertical, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { StatusMark } from "@/components/issues/status-mark";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { HolderSelect, STATE_KINDS, StateDialog } from "@/components/settings/state-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useWorkspace } from "@/components/workspace-provider";
import { cn, getErrorMessage } from "@/lib/utils";

type State = NonNullable<FunctionReturnType<typeof api.teams.getById>>["workflowStates"][number];

const HOLDERS: Record<Role, string> = { productLead: "lead", designer: "designer", developer: "developer", qa: "tester" };

const COLUMNS =
  "grid grid-cols-[28px_28px_minmax(0,1fr)_136px] items-center @lg:grid-cols-[28px_28px_minmax(0,1fr)_176px_64px] @2xl:grid-cols-[30px_32px_minmax(0,1fr)_142px_176px_72px]";

export default function TeamWorkflowPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = React.use(params);
  const { slug } = useWorkspace();
  const team = useQuery(api.teams.getById, { teamId: teamId as Id<"teams"> });
  const update = useMutation(api.workflows.update);
  const setDefault = useMutation(api.workflows.setDefault);
  const remove = useMutation(api.workflows.remove);
  // The rows stay where they were dropped while the server catches up.
  const reorder = useMutation(api.workflows.reorder).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.teams.getById, { teamId: args.teamId });
    if (!current) return;
    const byId = new Map(current.workflowStates.map((s) => [s._id, s]));
    store.setQuery(api.teams.getById, { teamId: args.teamId }, { ...current, workflowStates: args.orderedIds.map((id) => byId.get(id)!) });
  });
  const [editing, setEditing] = React.useState<State | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<State | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  if (!team) return null;
  const states = team.workflowStates;
  const ids = states.map((s) => s._id);
  const example = states.findLast((s) => s.type === "started" && s.role);

  async function run(change: Promise<unknown>, failure: string) {
    try {
      await change;
    } catch (error) {
      toast.error(getErrorMessage(error, failure));
    }
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const orderedIds = arrayMove(ids, ids.indexOf(active.id as Id<"workflowStates">), ids.indexOf(over.id as Id<"workflowStates">));
    void run(reorder({ teamId: team!._id, orderedIds }), "Failed to move the state");
  }

  async function handleDelete() {
    if (!deleting) return;
    await run(remove({ stateId: deleting._id }), "Failed to delete the state");
    setDeleting(null);
  }

  return (
    <div>
      <SettingsHeading
        title="Workflow"
        description={
          "Every state says who has the issue." +
          (example ? ` Move an issue to ${example.name} and it lands with its ${HOLDERS[example.role!]}, in their My issues and their Inbox.` : "")
        }
      />

      <div aria-hidden className={cn(COLUMNS, "mt-7 border-b pb-2 text-xs font-medium text-muted-foreground")}>
        <span className="col-start-3 pl-1.5">State</span>
        <span className="@max-2xl:hidden">Counts as</span>
        <span>Who has it</span>
        <span className="pr-3 text-right @max-lg:hidden">Issues</span>
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul aria-label="States">
            {states.map((state) => (
              <StateRow
                key={state._id}
                state={state}
                issuesHref={`/${slug}/team/${team._id}/issues?status=${encodeURIComponent(state.name)}`}
                onHolderChange={(role) => run(update({ stateId: state._id, role }), "Failed to change who has it")}
                onEdit={() => setEditing(state)}
                onMakeDefault={() => run(setDefault({ stateId: state._id }), "Failed to change where new issues start")}
                onDelete={() =>
                  state.issueCount > 0
                    ? toast.error(`There are issues in ${state.name}. Move them to another state first`)
                    : setDeleting(state)
                }
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <Button variant="ghost" className="mt-2" onClick={() => setEditing("new")}>
        <Plus />
        Add state
      </Button>

      <div className="mt-8 border-b pb-4 text-[13px]">
        <h2 className="font-medium">When nobody fills the role</h2>
        <p className="mt-0.5 text-muted-foreground">The issue goes to its lead, so it never sits with no one.</p>
      </div>

      <StateDialog teamId={team._id} state={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        title={`Delete ${deleting?.name}?`}
        description="Issues can no longer go there. This cannot be undone."
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

function StateRow({
  state,
  issuesHref,
  onHolderChange,
  onEdit,
  onMakeDefault,
  onDelete,
}: {
  state: State;
  issuesHref: string;
  onHolderChange: (role: Role | null) => void;
  onEdit: () => void;
  onMakeDefault: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: state._id });
  const issues = `${state.issueCount} issue${state.issueCount === 1 ? "" : "s"} in ${state.name}`;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(COLUMNS, "group relative h-12 border-b bg-background text-[13px]", isDragging && "z-10 rounded-md shadow-overflow")}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Move ${state.name}`}
        title="Drag to move"
        className="absolute top-1/2 -left-5 flex h-8 w-5 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing [@media(hover:none)]:opacity-100"
      >
        <GripVertical className="size-4" />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" aria-label={`${state.name}: edit, delete and more`} title="Edit, delete and more" />}>
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={onEdit}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          {!state.isDefault && (
            <>
              <DropdownMenuItem onClick={onMakeDefault}>
                <CirclePlay />
                Start new issues here
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <StatusMark type={state.type} role={state.role} className="justify-self-center" />
      <span className="flex min-w-0 flex-col pr-3 pl-1.5 @lg:flex-row @lg:items-baseline @lg:gap-2.5">
        <span className="truncate font-medium">{state.name}</span>
        {state.isDefault && <span className="truncate text-xs text-muted-foreground">New issues start here</span>}
      </span>
      <span className="text-muted-foreground @max-2xl:hidden">{STATE_KINDS[state.type]}</span>
      <HolderSelect value={state.role ?? null} onChange={onHolderChange} label={`Who has issues in ${state.name}`} />
      <span className="pr-3 text-right text-muted-foreground tabular-nums @max-lg:hidden">
        {state.issueCount > 0 ? (
          <Link
            href={issuesHref as any}
            aria-label={issues}
            title={issues}
            className="rounded-sm hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {state.issueCount}
          </Link>
        ) : (
          0
        )}
      </span>
    </li>
  );
}
