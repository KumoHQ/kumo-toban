"use client";

import * as React from "react";
import {
  Archive,
  AtSign,
  Building2,
  Calendar,
  CircleDashed,
  Flag,
  FolderKanban,
  Layers,
  ListFilter,
  SlidersHorizontal,
  Tag,
  Target,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { WorkflowState } from "@/components/issues/issue-ads";
import { NO_MILESTONE, NO_PROJECT, type BoardOrder } from "@/components/issues/issue-filter-utils";
import type { GroupBy } from "@/components/issues/issue-list";
import { IssueSearchInput } from "@/components/issues/issue-search-input";
import { IssueTypeIcon, issueTypeConfig, type IssueType } from "@/components/issues/issue-type-icon";
import type { IssueLabel } from "@/components/issues/label-chip";
import { PriorityIcon, priorityConfig, type Priority } from "@/components/issues/priority-icon";
import { StatusMark } from "@/components/issues/status-mark";

export type FilterState = {
  status: string[];
  priority: Priority[];
  assigneeId: string[];
  labelId: string[];
  type: string[];
  dueDate: string[];
  milestoneId: string[];
  projectId: string[];
  /** People tagged in the issue's newest comment. */
  mentionedId: string[];
  /** On the dashboard only. A saved view has neither, so leave them out everywhere else. */
  workspaceId?: string[];
  teamId?: string[];
};

export type SortBy = "priority" | "created" | "updated" | "dueDate";

type FilterProps = {
  filters: FilterState;
  onFiltersChange: (filters: FilterState) => void;
  workflowStates?: WorkflowState[];
  members?: { userId: string; user?: { name?: string } | null }[];
  labels?: IssueLabel[];
  milestones?: { _id: string; name: string; projectName: string }[];
  /** Omit on a project's own page, where it would always be that project. */
  projects?: { _id: string; name: string }[];
  workspaces?: { _id: string; name: string }[];
  teams?: { _id: string; name: string }[];
};

type Option = { value: string; label: string; icon?: React.ReactNode };
type Section = { key: keyof FilterState; label: string; icon: React.ReactNode; options: Option[] };

const GROUP_BY: Record<GroupBy, string> = {
  turn: "Who has it",
  holder: "Who has it",
  team: "Team",
  status: "Status",
  priority: "Priority",
  assignee: "Assignee",
  milestone: "Milestone",
  none: "None",
};

const SORT_BY: Record<SortBy, string> = {
  priority: "Priority",
  dueDate: "Due date",
  created: "Created",
  updated: "Updated",
};

const CARD_ORDER: Record<BoardOrder, string> = {
  manual: "Manual (drag order)",
  newest: "Newest first",
  oldest: "Oldest first",
};

const DUE_DATES: Option[] = [
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "this_week", label: "Due this week" },
  { value: "this_month", label: "Due this month" },
  { value: "no_date", label: "No due date" },
];

function filterSections({ workflowStates, members, labels, milestones, projects, workspaces, teams }: FilterProps): Section[] {
  const people = (members ?? []).map((m) => ({ value: m.userId, label: m.user?.name ?? "Unknown" }));
  const sections: Section[] = [
    {
      key: "workspaceId",
      label: "Workspace",
      icon: <Building2 />,
      options: (workspaces ?? []).map((w) => ({ value: w._id, label: w.name })),
    },
    { key: "teamId", label: "Team", icon: <UsersRound />, options: (teams ?? []).map((t) => ({ value: t._id, label: t.name })) },
    {
      key: "status",
      label: "Status",
      icon: <CircleDashed />,
      options: (workflowStates ?? []).map((s) => ({
        value: s.name,
        label: s.name,
        icon: <StatusMark type={s.type} role={s.role} />,
      })),
    },
    {
      key: "priority",
      label: "Priority",
      icon: <Flag />,
      options: (["urgent", "high", "medium", "low", "none"] as const).map((p) => ({
        value: p,
        label: priorityConfig[p].label,
        icon: <PriorityIcon priority={p} />,
      })),
    },
    { key: "assigneeId", label: "Assignee", icon: <UserRound />, options: people },
    { key: "mentionedId", label: "Tagged in last comment", icon: <AtSign />, options: people },
    {
      key: "labelId",
      label: "Label",
      icon: <Tag />,
      options: (labels ?? []).map((l) => ({
        value: l._id,
        label: l.name,
        icon: <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: l.color }} />,
      })),
    },
    {
      key: "projectId",
      label: "Project",
      icon: <FolderKanban />,
      options: projects?.length
        ? [{ value: NO_PROJECT, label: "No project" }, ...projects.map((p) => ({ value: p._id, label: p.name }))]
        : [],
    },
    {
      key: "milestoneId",
      label: "Milestone",
      icon: <Target />,
      options: milestones?.length
        ? [
            { value: NO_MILESTONE, label: "No milestone" },
            // Two projects may each have a "Phase 2", so the project is part of the name.
            ...milestones.map((m) => ({ value: m._id, label: `${m.projectName} · ${m.name}` })),
          ]
        : [],
    },
    {
      key: "type",
      label: "Type",
      icon: <Layers />,
      options: (Object.keys(issueTypeConfig) as IssueType[]).map((t) => ({
        value: t,
        label: issueTypeConfig[t].label,
        icon: <IssueTypeIcon type={t} />,
      })),
    },
    { key: "dueDate", label: "Due date", icon: <Calendar />, options: DUE_DATES },
  ];
  return sections.filter((s) => s.options.length > 0);
}

function withToggled(filters: FilterState, key: keyof FilterState, value: string): FilterState {
  const current: string[] = filters[key] ?? [];
  return { ...filters, [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] };
}

/** Search, Filter and Display, for a page header's actions. `ActiveFilters` shows what is on. */
export function IssueFilters({
  search,
  onSearchChange,
  groupBy,
  onGroupByChange,
  availableGroupBy = ["status", "priority", "assignee", "milestone", "none"],
  sortBy,
  onSortByChange,
  orderBy,
  onOrderByChange,
  showArchived,
  onShowArchivedChange,
  ...props
}: FilterProps & {
  search: string;
  onSearchChange: (q: string) => void;
  groupBy?: GroupBy;
  onGroupByChange?: (groupBy: GroupBy) => void;
  availableGroupBy?: GroupBy[];
  sortBy?: SortBy;
  onSortByChange?: (sortBy: SortBy) => void;
  /** The order of cards in a board's columns. */
  orderBy?: BoardOrder;
  onOrderByChange?: (orderBy: BoardOrder) => void;
  showArchived?: boolean;
  onShowArchivedChange?: (show: boolean) => void;
}) {
  const { filters, onFiltersChange } = props;
  return (
    <>
      <IssueSearchInput value={search} onChange={onSearchChange} className="w-44 @max-3xl/header:w-36" />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" aria-label="Filter" />}>
          <ListFilter className="size-4" />
          <span className="@max-3xl/header:hidden">Filter</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {filterSections(props).map((section) => (
            <DropdownMenuSub key={section.key}>
              <DropdownMenuSubTrigger className="[&>svg:first-child]:text-muted-foreground">
                {section.icon}
                {section.label}
                {!!filters[section.key]?.length && (
                  <span className="text-xs text-muted-foreground tabular-nums">{filters[section.key]?.length}</span>
                )}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-w-72">
                {section.options.map((option) => (
                  <DropdownMenuCheckboxItem
                    key={option.value}
                    checked={(filters[section.key] as string[] | undefined)?.includes(option.value)}
                    onCheckedChange={() => onFiltersChange(withToggled(filters, section.key, option.value))}
                  >
                    {option.icon}
                    <span className="truncate">{option.label}</span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {(onGroupByChange || onOrderByChange) && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" aria-label="Display" />}>
            <SlidersHorizontal className="size-4" />
            <span className="@max-3xl/header:hidden">Display</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {onGroupByChange && (
              <RadioSection
                label="Group by"
                value={groupBy ?? "status"}
                options={availableGroupBy.map((g) => [g, GROUP_BY[g]])}
                onChange={(v) => onGroupByChange(v as GroupBy)}
              />
            )}
            {onSortByChange && (
              <>
                <DropdownMenuSeparator />
                <RadioSection
                  label="Sort by"
                  value={sortBy ?? "priority"}
                  options={Object.entries(SORT_BY)}
                  onChange={(v) => onSortByChange(v as SortBy)}
                />
              </>
            )}
            {onOrderByChange && (
              <RadioSection
                label="Order within columns"
                value={orderBy ?? "manual"}
                options={Object.entries(CARD_ORDER)}
                onChange={(v) => onOrderByChange(v as BoardOrder)}
              />
            )}
            {onShowArchivedChange && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={showArchived} onCheckedChange={onShowArchivedChange}>
                  <Archive className="text-muted-foreground" />
                  Show archived
                </DropdownMenuCheckboxItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}

function RadioSection({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
}) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
        {options.map(([v, text]) => (
          <DropdownMenuRadioItem key={v} value={v}>
            {text}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

/** The filters that are on, each removable. Nothing when there are none. `children` follow the chips. */
export function ActiveFilters({ children, ...props }: FilterProps & { children?: React.ReactNode }) {
  const { filters, onFiltersChange } = props;
  const sections = filterSections(props);
  const keys = Object.keys(filters) as (keyof FilterState)[];
  const active = keys.flatMap((key) =>
    (filters[key] ?? []).map((value) => {
      const section = sections.find((s) => s.key === key);
      const option = section?.options.find((o) => o.value === value);
      // Status and priority values read as names; the rest are ids until their options have loaded.
      const label = option?.label ?? (key === "status" ? value : "Unknown");
      return { key, value, label, name: `${section?.label ?? "Filter"}: ${label}`, icon: option?.icon };
    }),
  );
  if (active.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b px-5 py-2">
      {active.map(({ key, value, label, name, icon }) => (
        <span
          key={`${key}-${value}`}
          title={name}
          className="inline-flex h-6 max-w-60 items-center gap-1.5 rounded-full border bg-card pl-2 text-xs [&>svg]:size-3.5"
        >
          {key === "mentionedId" ? <AtSign className="text-muted-foreground" /> : icon}
          <span className="truncate">{label}</span>
          <button
            type="button"
            onClick={() => onFiltersChange(withToggled(filters, key, value))}
            aria-label={`Remove filter ${name}`}
            className="flex h-full cursor-pointer items-center rounded-r-full pr-2 pl-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <Button variant="ghost" size="xs" onClick={() => onFiltersChange(Object.fromEntries(keys.map((key) => [key, []])) as unknown as FilterState)}>
        Clear
      </Button>
      {children}
    </div>
  );
}
