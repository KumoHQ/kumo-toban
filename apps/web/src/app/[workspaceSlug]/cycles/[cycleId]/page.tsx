"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { ListPlus, MoreHorizontal, Pencil, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { AddIssuesDialog } from "@/components/cycles/add-issues-dialog";
import { CompleteCycleDialog } from "@/components/cycles/complete-cycle-dialog";
import { type Cycle, CycleDialog } from "@/components/cycles/cycle-dialog";
import { CycleOverview } from "@/components/cycles/cycle-overview";
import { DetailHeader, MAIN } from "@/components/detail-page";
import { BulkActionBar } from "@/components/issues/bulk-action-bar";
import { applyIssueFilters } from "@/components/issues/issue-filter-utils";
import { ActiveFilters, IssueFilters } from "@/components/issues/issue-filters";
import { IssueList } from "@/components/issues/issue-list";
import { issueRows, sortIssueRows, statesOf } from "@/components/issues/issue-rows";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { useIssueSelection } from "@/components/issues/use-issue-selection";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { peopleById } from "@/lib/crew";
import { cycleDates } from "@/lib/cycles";
import { getErrorMessage } from "@/lib/utils";

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "issues", label: "Issues" },
] as const;

export default function CyclePage({ params }: { params: Promise<{ cycleId: string }> }) {
  const { cycleId } = React.use(params);
  const { workspaceId, slug } = useWorkspace();
  const cycles = useQuery(api.cycles.list, { workspaceId });
  const cycle = cycles?.find((c) => c._id === cycleId);

  if (!cycles) {
    return (
      <div className="flex min-h-svh flex-1 flex-col" aria-busy="true" aria-label="Loading the cycle">
        <div className="h-[52px] shrink-0 border-b" />
        <div className={`${MAIN} flex flex-col gap-6 pt-6`}>
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-[250px] w-full" />
        </div>
      </div>
    );
  }
  if (!cycle) {
    return (
      <div className="flex min-h-svh flex-1 items-center justify-center">
        <EmptyState
          icon={RefreshCw}
          title="Cycle not found"
          description="It was deleted, or it is in another workspace."
          action={
            <Button size="sm" variant="outline" render={<Link href={`/${slug}/cycles` as any} />}>
              All cycles
            </Button>
          }
        />
      </div>
    );
  }
  return <CycleView cycle={cycle} cycles={cycles} />;
}

function CycleView({ cycle, cycles }: { cycle: Cycle; cycles: Cycle[] }) {
  const { workspaceId, slug, role } = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const { searchParams, updateParams, filters, search, groupBy, sortBy, selectedIssueId, openIssue } = useIssueParams();
  const tab = searchParams.get("tab") === "issues" ? "issues" : "overview";
  const selection = useIssueSelection();

  const issues = useQuery(api.issues.list, { workspaceId, cycleId: cycle._id });
  const members = useQuery(api.members.list, { workspaceId });
  const labels = useQuery(api.labels.list, { workspaceId });
  const projects = useQuery(api.projects.list, { workspaceId });
  const milestones = useQuery(api.projects.listWorkspaceMilestones, { workspaceId });
  const start = useMutation(api.cycles.start);
  const remove = useMutation(api.cycles.remove);
  const [dialog, setDialog] = React.useState<"edit" | "add" | "complete" | "delete" | null>(null);
  const dialogProps = (name: typeof dialog) => ({ open: dialog === name, onOpenChange: (open: boolean) => setDialog(open ? name : null) });

  const canEdit = role !== "viewer";
  const people = peopleById(members);
  const open =
    issues && issueRows(issues, people, labels).filter((i) => i.statusType !== "completed" && i.statusType !== "cancelled");
  // Drafts come in order of their first day. One from before this cycle, never started, is not what comes next.
  const next = cycles.find((c) => c.status === "draft" && c._id !== cycle._id && c.startDate >= cycle.startDate);

  const filterProps = {
    filters,
    onFiltersChange: updateParams,
    workflowStates: statesOf(issues ?? []),
    members,
    labels,
    milestones,
    projects,
  };

  async function startCycle() {
    try {
      await start({ cycleId: cycle._id });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to start the cycle"));
    }
  }

  async function deleteCycle() {
    try {
      await remove({ cycleId: cycle._id });
      router.replace(`/${slug}/cycles` as any);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete the cycle"));
    }
  }

  function tabHref(value: string) {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("tab");
    if (value !== "overview") next.set("tab", value);
    return next.size ? `${pathname}?${next}` : pathname;
  }

  return (
    <div className="flex min-h-svh min-w-0 flex-1 flex-col md:[--page-header:52px]">
      <DetailHeader
        parent={{ label: "Cycles", href: `/${slug}/cycles` }}
        name={cycle.name}
        note={cycleDates(cycle)}
        tabs={<Segmented label="Cycle" value={tab} options={TABS} hrefFor={tabHref} />}
      >
        {canEdit && cycle.status !== "completed" && (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Cycle actions" title="Cycle actions" />}>
                <MoreHorizontal />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => setDialog("add")}>
                  <ListPlus />
                  Add issues…
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setDialog("edit")}>
                  <Pencil />
                  Edit cycle…
                </DropdownMenuItem>
                {cycle.status === "draft" && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => setDialog("delete")}>
                      <Trash2 />
                      Delete cycle…
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            {cycle.status === "active" ? (
              <Button variant="outline" size="sm" className="ml-1.5" onClick={() => setDialog("complete")}>
                Complete cycle
              </Button>
            ) : (
              <Button size="sm" className="ml-1.5" onClick={startCycle}>
                Start cycle
              </Button>
            )}
          </>
        )}
      </DetailHeader>

      {tab === "overview" ? (
        <CycleOverview
          cycle={cycle}
          next={next}
          open={open}
          canEdit={canEdit}
          selectedIssueId={selectedIssueId}
          onIssueClick={openIssue}
          onAddIssues={() => setDialog("add")}
        />
      ) : (
        <>
          <h1 className="sr-only">{cycle.name}</h1>
          <div className="@container/header flex flex-wrap items-center justify-end gap-1.5 border-b px-5 py-2">
            <IssueFilters
              {...filterProps}
              search={search}
              onSearchChange={(q) => updateParams({ q: q || null })}
              groupBy={groupBy}
              onGroupByChange={(v) => updateParams({ groupBy: v })}
              sortBy={sortBy}
              onSortByChange={(v) => updateParams({ sortBy: v })}
            />
          </div>
          <ActiveFilters {...filterProps} />
          <IssueList
            showTeam
            issues={issues && sortIssueRows(issueRows(applyIssueFilters(issues, filters, search), people, labels), sortBy)}
            groupBy={groupBy}
            selectedIssueId={selectedIssueId}
            onIssueClick={openIssue}
            isLoading={issues === undefined}
            selection={canEdit ? selection : undefined}
          />
          <BulkActionBar
            selectedIds={selection.selectedIds}
            selectedCount={selection.selectedCount}
            onDeselectAll={selection.deselectAll}
            members={members}
            cycles={cycles}
          />
        </>
      )}

      <CycleDialog cycle={cycle} {...dialogProps("edit")} />
      <AddIssuesDialog cycle={cycle} {...dialogProps("add")} />
      <CompleteCycleDialog
        cycle={cycle}
        next={next}
        open={open}
        isOpen={dialog === "complete"}
        onOpenChange={dialogProps("complete").onOpenChange}
      />
      <ConfirmDialog
        title={`Delete ${cycle.name}?`}
        description="Its issues stay, without a cycle."
        onConfirm={deleteCycle}
        {...dialogProps("delete")}
      />
    </div>
  );
}
