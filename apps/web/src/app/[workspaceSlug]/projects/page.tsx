"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { CalendarRange, Layers, List, ListFilter, Plus, SlidersHorizontal } from "lucide-react";
import * as React from "react";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { PageHeader } from "@/components/page-header";
import { ProjectDialog } from "@/components/projects/project-dialog";
import { ProjectsList } from "@/components/projects/projects-list";
import { type ListedProject, ProjectsTimeline } from "@/components/projects/projects-timeline";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { useFoldedGroups } from "@/hooks/use-folded-groups";
import { useIsMobile } from "@/hooks/use-mobile";
import { useStoredValue } from "@/hooks/use-stored-value";
import { PROJECT_STATUSES, type ProjectStatus } from "@/lib/projects";
import { cn } from "@/lib/utils";

const SHOW = [
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "all", label: "All" },
] as const;
type Show = (typeof SHOW)[number]["value"];

const ORDER = { target: "Target date", name: "Name", progress: "Progress" };
type Order = keyof typeof ORDER;

const VIEWS = [
  { value: "list", label: "List", icon: List },
  { value: "timeline", label: "Timeline", icon: CalendarRange },
] as const;

const NO_LEAD = "none";

function isShown({ status }: ListedProject, show: Show): boolean {
  if (show === "completed") return status === "completed";
  return show === "all" || (status !== "completed" && status !== "cancelled");
}

function inOrder(projects: ListedProject[], order: Order): ListedProject[] {
  return [...projects].sort((a, b) => {
    const byName = a.name.localeCompare(b.name);
    if (order === "target") return (a.targetDate ?? Infinity) - (b.targetDate ?? Infinity) || byName;
    return order === "progress" ? b.progress - a.progress || byName : byName;
  });
}

export default function ProjectsPage() {
  const { workspaceId, slug, role } = useWorkspace();
  const isAdmin = role === "admin" || role === "owner";
  const projects = useQuery(api.projects.list, { workspaceId });
  const { searchParams, updateParams } = useIssueParams();
  const folded = useFoldedGroups();
  const isMobile = useIsMobile();
  const [storedView, storeView] = useStoredValue("kumo:projects-view");
  const [createOpen, setCreateOpen] = React.useState(false);

  // Months need room, so a phone starts on the list.
  const view = storedView === "list" || storedView === "timeline" ? storedView : isMobile ? "list" : "timeline";
  const show = SHOW.find((s) => s.value === searchParams.get("show"))?.value ?? "all";
  const order = (searchParams.get("order") ?? "target") as Order;
  // Someone who leads nothing any more is not in the filter's list, so they could not be taken out of it.
  const leads = searchParams.getAll("lead").filter((id) => projects?.some((p) => (p.lead?._id ?? NO_LEAD) === id));

  const shown = (projects ?? []).filter((p) => isShown(p, show) && (leads.length === 0 || leads.includes(p.lead?._id ?? NO_LEAD)));
  const groups = Object.entries(PROJECT_STATUSES).flatMap(([status, label]) => {
    const inGroup = shown.filter((p) => p.status === status);
    const id = `project:${status}`;
    return inGroup.length ? [{ id, status: status as ProjectStatus, label, projects: inOrder(inGroup, order), isOpen: folded.isOpen(id) }] : [];
  });
  const viewProps = { groups, onToggle: folded.toggle, hrefFor: (projectId: string) => `/${slug}/projects/${projectId}` };

  return (
    // The timeline scrolls both ways inside the page, so its months stay in sight.
    <div className={cn("flex min-w-0 flex-1 flex-col", view === "timeline" && "h-svh")}>
      <PageHeader
        title="Projects"
        beside={
          <Segmented
            label="Show"
            value={show}
            options={SHOW}
            onChange={(value) => updateParams({ show: value === "all" ? null : value })}
          />
        }
        actions={
          <>
            <LeadFilter projects={projects ?? []} leads={leads} onChange={(lead) => updateParams({ lead })} />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="sm" aria-label="Display" />}>
                <SlidersHorizontal />
                <span className="@max-3xl/header:sr-only">Display</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Order by</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={order} onValueChange={(value) => updateParams({ order: value === "target" ? null : value })}>
                    {Object.entries(ORDER).map(([value, label]) => (
                      <DropdownMenuRadioItem key={value} value={value}>
                        {label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Segmented label="View" value={view} options={VIEWS} onChange={storeView} />
            {isAdmin && (
              <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
                <Plus />
                New project
              </Button>
            )}
          </>
        }
      />

      {!projects ? (
        <div className="flex flex-col gap-1 p-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-16">
          {projects.length === 0 ? (
            <EmptyState
              icon={Layers}
              title="No projects yet"
              description="A project groups issues from any team and tracks them together."
              action={
                isAdmin && (
                  <Button size="sm" variant="outline" onClick={() => setCreateOpen(true)}>
                    <Plus />
                    New project
                  </Button>
                )
              }
            />
          ) : (
            <EmptyState
              icon={Layers}
              title="No projects match"
              action={
                <Button size="sm" variant="outline" onClick={() => updateParams({ show: null, lead: null })}>
                  Show all projects
                </Button>
              }
            />
          )}
        </div>
      ) : view === "timeline" ? (
        <ProjectsTimeline {...viewProps} />
      ) : (
        <ProjectsList {...viewProps} />
      )}

      <ProjectDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}

function LeadFilter({ projects, leads, onChange }: { projects: ListedProject[]; leads: string[]; onChange: (leads: string[]) => void }) {
  const people = new Map(projects.flatMap((p) => (p.lead ? [[p.lead._id as string, p.lead.name ?? p.lead.email] as const] : [])));
  const options = [...people].sort((a, b) => a[1].localeCompare(b[1]));
  if (projects.some((p) => !p.lead)) options.push([NO_LEAD, "No lead"]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
        <ListFilter />
        <span className="@max-3xl/header:sr-only">Filter</span>
        {leads.length > 0 && <span className="tabular-nums">{leads.length}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-52 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Lead</DropdownMenuLabel>
          {options.map(([id, name]) => (
            <DropdownMenuCheckboxItem
              key={id}
              checked={leads.includes(id)}
              closeOnClick={false}
              onCheckedChange={(checked) => onChange(checked ? [...leads, id] : leads.filter((lead) => lead !== id))}
            >
              <span className="truncate">{name}</span>
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
