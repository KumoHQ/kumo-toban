import type { TeamTemplate } from "@kumo-toban/backend/convex/lib/workspaceTemplates";
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  CircleUser,
  FileText,
  Inbox,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { inListOrder } from "@/components/issues/issue-ads";
import { PriorityIcon, type Priority } from "@/components/issues/priority-icon";
import { StatusMark } from "@/components/issues/status-mark";
import { cn } from "@/lib/utils";

/** Stand-ins, dealt out to the states in order. */
const SAMPLES: [Priority, string][] = [
  ["urgent", "Uploads stop when the connection drops"],
  ["high", "Keep a draft when the tab is closed"],
  ["medium", "Remember the last filter on each list"],
  ["high", "Reset a password without calling support"],
  ["medium", "Show who else has the page open"],
  ["low", "Rewrite the message for an empty search"],
  ["medium", "Dark colours for the charts"],
  ["low", "A shorter form for new customers"],
  ["high", "Search is slow with many projects"],
  ["medium", "Export a report as a spreadsheet"],
  ["medium", "Larger buttons on small screens"],
  ["low", "Copy a link to one comment"],
  ["low", "Sort the list by last change"],
  ["low", "Print an invoice on one page"],
];

const WORKSPACE_LINKS: [LucideIcon, string][] = [
  [Layers, "Projects"],
  [RefreshCw, "Cycles"],
  [BarChart3, "Analytics"],
  [FileText, "Documents"],
  [Sparkles, "AI chat"],
];

/** The workspace being set up, as its first team's list will look. A picture: nothing in it can be used. */
export function WorkspacePreview({ name, issueKey, teams }: { name: string; issueKey: string; teams: Pick<TeamTemplate, "name" | "workflowStates">[] }) {
  const team = teams[0]!;
  const samples = SAMPLES.map(([priority, title], i) => ({ priority, title, key: `${issueKey}-${SAMPLES.length - i}` }));
  const groups = inListOrder(team.workflowStates).map((state) => ({
    state,
    issues: state.role ? samples.splice(0, state.type === "started" ? 3 : 5) : [],
  }));

  return (
    <div
      aria-hidden
      className="flex h-[900px] w-[1200px] origin-top-left scale-80 overflow-hidden rounded-2xl bg-background text-[13px] shadow-overflow select-none"
    >
      <div className="flex w-[232px] shrink-0 flex-col gap-5 bg-sidebar p-2 text-muted-foreground">
        <div className="flex flex-col gap-1.5">
          <div className="flex h-9 items-center gap-2.5 px-2 font-semibold text-foreground">
            <Logo className="size-6" />
            <span className="flex-1 truncate">{name}</span>
            <ChevronDown className="size-4 text-muted-foreground" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="flex h-7.5 flex-1 items-center gap-1.5 rounded-md bg-card px-2">
              <Search className="size-4" />
              Search or jump to
            </span>
            <span className="flex size-7.5 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Plus className="size-4" />
            </span>
          </div>
        </div>
        <div>
          <SideRow icon={<Inbox className="size-4" />}>Inbox</SideRow>
          <SideRow icon={<CircleUser className="size-4" />}>My issues</SideRow>
        </div>
        <div>
          <SideLabel>Teams</SideLabel>
          {teams.map((t, i) => (
            <SideRow
              key={i}
              isCurrent={i === 0}
              icon={
                <span className="flex size-4 items-center justify-center rounded-sm bg-muted-foreground text-[10px] leading-none font-semibold text-sidebar">
                  {t.name.charAt(0).toUpperCase()}
                </span>
              }
            >
              {t.name}
            </SideRow>
          ))}
        </div>
        <div>
          <SideLabel>Workspace</SideLabel>
          {WORKSPACE_LINKS.map(([Icon, label]) => (
            <SideRow key={label} icon={<Icon className="size-4" />}>
              {label}
            </SideRow>
          ))}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex h-[52px] items-center border-b px-5 text-lg font-semibold tracking-tight">
          <span className="truncate">{team.name}</span>
        </div>
        {groups.map(({ state, issues }) => (
          <div key={state.name}>
            <div className="flex h-[34px] items-center gap-2.5 border-b bg-muted pl-3">
              {issues.length > 0 ? <ChevronDown className="size-4 text-muted-foreground" /> : <ChevronRight className="size-4 text-muted-foreground" />}
              <StatusMark type={state.type} role={state.role} />
              <span className="font-semibold">{state.name}</span>
              {issues.length > 0 && <span className="text-muted-foreground tabular-nums">{issues.length}</span>}
            </div>
            {issues.map((issue) => (
              <div key={issue.key} className="flex h-9 items-center gap-2.5 border-b pl-[38px]">
                <PriorityIcon priority={issue.priority} />
                <span className="w-[4.5rem] text-xs text-muted-foreground tabular-nums">{issue.key}</span>
                <StatusMark type={state.type} role={state.role} />
                <span className="truncate font-medium">{issue.title}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function SideLabel({ children }: { children: string }) {
  return <p className="px-2 pb-1.5 text-xs font-medium">{children}</p>;
}

function SideRow({ icon, isCurrent, children }: { icon: ReactNode; isCurrent?: boolean; children: string }) {
  return (
    <div className={cn("flex h-7.5 items-center gap-2 rounded-md px-2 font-medium", isCurrent && "bg-card font-semibold text-foreground")}>
      {icon}
      <span className="truncate">{children}</span>
    </div>
  );
}
