"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { type RequestForQueries, useQueries, useQuery } from "convex/react";
import {
  ArrowRight,
  BarChart3,
  Bot,
  CircleUser,
  FileText,
  Inbox,
  Layers,
  LayoutDashboard,
  LayoutList,
  Link2,
  Maximize2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { getDocIcon } from "@/components/documents/document-ads";
import { copyIssueLink } from "@/components/issues/issue-detail";
import { IssueWorkspace } from "@/components/issues/issue-workspace";
import { TEAM_VIEW_KEY } from "@/components/issues/list-board-switch";
import { StatusMark } from "@/components/issues/status-mark";
import { useHandoffs } from "@/components/issues/use-handoffs";
import type { IssueDetail } from "@/components/issues/use-update-issue";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { useWorkspace } from "@/components/workspace-provider";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useStoredValue } from "@/hooks/use-stored-value";
import { matchesWords } from "@/lib/issue-search";
import { isPlatformStaff } from "@/lib/utils";

type Row = {
  id: string;
  label: string;
  icon: React.ReactNode;
  /** Quiet text at the end of the line. */
  hint?: string | null;
  shortcut?: string;
  /** Other words that find it. */
  also?: string;
  run: () => void;
};

/** Search, go to a page, or act on the open issue. Opens with ⌘K, or from the search box in the sidebar. */
export function CommandPalette({ onCreateIssue }: { onCreateIssue: () => void }) {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    const show = () => setOpen(true);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("open-command-palette", show);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("open-command-palette", show);
    };
  }, []);

  return (
    <CommandDialog open={open} onOpenChange={setOpen} title="Search or jump to" description="Search, go to a page, or act on the open issue.">
      <Palette close={() => setOpen(false)} onCreateIssue={onCreateIssue} />
    </CommandDialog>
  );
}

/** The issue open beside the list, or the one whose own page this is. */
function useOpenIssue(): IssueDetail | null {
  const { workspaceId } = useWorkspace();
  const panelId = useSearchParams().get("issue");
  const { identifier } = useParams<{ identifier?: string }>();
  // An issue that is gone or off limits comes back as an Error here; useQuery would throw it and take the palette down.
  const lookup = React.useMemo(
    (): RequestForQueries => (identifier ? { found: { query: api.issues.getByIdentifier, args: { workspaceId, identifier } } } : {}),
    [identifier, workspaceId],
  );
  const { found } = useQueries(lookup);
  const issueId = panelId ?? (found instanceof Error ? undefined : found?._id);
  const load = React.useMemo(
    (): RequestForQueries => (issueId ? { issue: { query: api.issues.getById, args: { issueId } } } : {}),
    [issueId],
  );
  const { issue } = useQueries(load);
  return !issue || issue instanceof Error ? null : issue;
}

function Palette({ close, onCreateIssue }: { close: () => void; onCreateIssue: () => void }) {
  const router = useRouter();
  const { workspaceId, slug } = useWorkspace();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const openIssue = useOpenIssue();
  const [leftIssue, setLeftIssue] = React.useState(false);
  const issue = leftIssue ? null : openIssue;

  const [text, setText] = React.useState("");
  const typed = text.trim();
  const settled = useDebouncedValue(typed, 200);
  // Only what was found for the words on screen: Enter must never open the result of an earlier search.
  const search = typed && settled === typed ? { workspaceId, query: typed, limit: 5 } : "skip";
  const issues = useQuery(api.search.searchIssues, search);
  const documents = useQuery(api.search.searchDocuments, search);
  const comments = useQuery(api.search.searchComments, search);
  const isSearching = !!typed && (!issues || !documents || !comments);

  const teams = useQuery(api.teams.list, { workspaceId });
  const views = useQuery(api.views.list, { workspaceId });
  const projects = useQuery(api.projects.list, { workspaceId });
  const [teamView] = useStoredValue(TEAM_VIEW_KEY);
  const isStaff = isPlatformStaff(useQuery(api.auth.getCurrentUser));

  const go = (path: string) => () => router.push(`/${slug}${path}` as any);
  const toIssue = (teamId: string, issueId: string) => go(`/team/${teamId}/issues?issue=${issueId}`);

  const places: Row[] = [
    { id: "new-issue", label: "New issue", also: "create", icon: <Plus />, shortcut: "C", run: onCreateIssue },
    ...(isStaff ? [{ id: "dashboard", label: "Dashboard", icon: <LayoutDashboard />, run: go("/dashboard") }] : []),
    { id: "inbox", label: "Inbox", icon: <Inbox />, run: go("/inbox") },
    { id: "my-issues", label: "My issues", icon: <CircleUser />, run: go("/my-issues") },
    { id: "projects", label: "Projects", icon: <Layers />, run: go("/projects") },
    { id: "cycles", label: "Cycles", icon: <RefreshCw />, run: go("/cycles") },
    { id: "analytics", label: "Analytics", icon: <BarChart3 />, run: go("/analytics") },
    { id: "documents", label: "Documents", icon: <FileText />, run: go("/documents") },
    { id: "ai-chat", label: "AI chat", icon: <Sparkles />, run: go("/ai-chat") },
    { id: "settings", label: "Settings", icon: <Settings />, run: go("/settings") },
    { id: "ai-agents", label: "AI agents", also: "settings MCP skills Codex Claude Code Cursor", icon: <Bot />, run: go("/settings/ai-agents") },
  ];
  const teamRows: Row[] = (teams ?? []).map((t) => ({
    id: t._id,
    label: t.name,
    hint: t.identifier,
    also: `${t.identifier} team`,
    icon: <LayoutList />,
    run: go(`/team/${t._id}/${teamView === "board" ? "board" : "issues"}`),
  }));
  const viewRows: Row[] = (views ?? []).map((v) => ({
    id: v._id,
    label: v.name,
    also: "view",
    icon: <Dot color={v.color} />,
    run: go(`/views/${v._id}`),
  }));
  const projectRows: Row[] = (projects ?? []).map((p) => ({
    id: p._id,
    label: p.name,
    also: "project",
    icon: <Layers style={{ color: p.color }} />,
    run: go(`/projects/${p._id}`),
  }));

  const groups: { heading: string; rows: Row[] }[] = typed
    ? [
        { heading: "Go to", rows: find([...places, ...teamRows, ...viewRows], typed) },
        {
          heading: "Issues",
          rows: (issues ?? []).map((i) => ({
            id: i._id,
            label: i.title,
            hint: i.identifier,
            icon: <StatusMark type={i.statusType} role={i.statusRole} label={i.status} />,
            run: toIssue(i.teamId, i._id),
          })),
        },
        { heading: "Projects", rows: find(projectRows, typed).slice(0, 5) },
        {
          heading: "Documents",
          rows: (documents ?? []).map((d) => {
            const Icon = getDocIcon(d.mimeType);
            return { id: d._id, label: d.name, hint: d.folderName, icon: <Icon />, run: () => void window.open(d.driveUrl, "_blank", "noreferrer") };
          }),
        },
        {
          heading: "Comments",
          rows: (comments ?? []).map((c) => ({
            id: c._id,
            label: c.snippet,
            hint: c.issueIdentifier,
            icon: <MessageSquare />,
            run: toIssue(c.teamId, c.issueId),
          })),
        },
      ]
    : issue
      ? []
      : [
          { heading: "Go to", rows: places },
          { heading: "Teams", rows: teamRows },
          { heading: "Views", rows: viewRows },
          { heading: "Projects", rows: projectRows },
        ];

  return (
    // It does its own matching: cmdk's would hide what the server found.
    <Command label="Search or jump to" shouldFilter={false} loop>
      <CommandInput
        ref={inputRef}
        placeholder={issue ? "Act on it, or search" : "Search or jump to"}
        value={text}
        onValueChange={setText}
        onKeyDown={(e) => {
          if (e.key === "Backspace" && !text) setLeftIssue(true);
        }}
      >
        {issue && (
          <button
            type="button"
            aria-label={`Leave ${issue.identifier} and search everything`}
            title="Search everything"
            onClick={() => {
              setLeftIssue(true);
              inputRef.current?.focus();
            }}
            className="flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm bg-accent px-2 text-[13px] tabular-nums hover:bg-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {issue.identifier}
            <X className="size-3.5" />
          </button>
        )}
      </CommandInput>

      {/* One height throughout, so the box doesn't jump with every letter. */}
      <CommandList className="h-[min(22rem,50dvh)] max-h-none">
        <CommandEmpty className="text-muted-foreground">{isSearching ? "" : `Nothing found for "${typed}"`}</CommandEmpty>
        {issue && (
          <IssueWorkspace workspaceId={issue.workspaceId} fallback={null}>
            <IssueRows issue={issue} typed={typed} close={close} />
          </IssueWorkspace>
        )}
        {groups.map((g) => (
          <Rows key={g.heading} {...g} close={close} />
        ))}
        {!isSearching && !!(issues?.length || documents?.length || comments?.length) && (
          <Rows
            close={close}
            rows={[{ id: "see-all", label: "See all results", icon: <Search />, run: go(`/search?q=${encodeURIComponent(typed)}`) }]}
          />
        )}
      </CommandList>

      <div className="flex h-10 shrink-0 items-center gap-4 border-t px-5 text-[13px] text-muted-foreground max-sm:hidden">
        <span className="flex items-center gap-1.5">
          <CommandShortcut>Enter</CommandShortcut> Run
        </span>
        <span className="flex items-center gap-1.5">
          <CommandShortcut>↑↓</CommandShortcut> Move
        </span>
        {issue && !text && <span className="ml-auto text-xs">Backspace searches everything</span>}
      </div>
    </Command>
  );
}

function find(rows: Row[], typed: string) {
  return typed ? rows.filter((r) => matchesWords(`${r.label} ${r.also ?? ""}`, typed)) : rows;
}

/** What can be done with the open issue: hand it on or back, move it, take its link. */
function IssueRows({ issue, typed, close }: { issue: IssueDetail; typed: string; close: () => void }) {
  const router = useRouter();
  const { slug, role } = useWorkspace();
  const isOwnPage = !!useParams<{ identifier?: string }>().identifier;
  const { next, back, others } = useHandoffs(issue);

  const rows: Row[] = [];
  if (role !== "viewer") {
    if (next) {
      rows.push({ id: "hand-on", label: next.label, also: next.state.name, hint: next.person?.name, shortcut: "H", icon: <ArrowRight />, run: next.run });
    }
    if (back) {
      rows.push({ id: "hand-back", label: back.label, also: back.state.name, hint: back.person?.name, icon: <Undo2 />, run: back.run });
    }
    for (const { state, label, person, run } of others) {
      rows.push({ id: `to-${state.name}`, label, also: "status", hint: person?.name, icon: <StatusMark {...state} />, run });
    }
  }
  rows.push({ id: "copy-link", label: "Copy link", icon: <Link2 />, run: () => copyIssueLink(slug, issue.identifier) });
  if (!isOwnPage) {
    rows.push({ id: "full-page", label: "Open full page", icon: <Maximize2 />, run: () => router.push(`/${slug}/issue/${issue.identifier}` as any) });
  }
  return <Rows heading="This issue" rows={find(rows, typed)} close={close} />;
}

function Rows({ heading, rows, close }: { heading?: string; rows: Row[]; close: () => void }) {
  if (rows.length === 0) return null;
  return (
    <CommandGroup heading={heading}>
      {rows.map((row) => (
        <CommandItem
          key={row.id}
          value={row.id}
          onSelect={() => {
            close();
            row.run();
          }}
        >
          {row.icon}
          <span className="truncate">{row.label}</span>
          <span className="ml-auto flex shrink-0 items-center gap-2.5 pl-3 text-[13px] text-muted-foreground tabular-nums">
            {row.hint}
            {row.shortcut && <CommandShortcut className="max-sm:hidden">{row.shortcut}</CommandShortcut>}
          </span>
        </CommandItem>
      ))}
    </CommandGroup>
  );
}

function Dot({ color }: { color?: string }) {
  return (
    <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
      <span className="size-2 rounded-full bg-muted-foreground" style={{ backgroundColor: color }} />
    </span>
  );
}
