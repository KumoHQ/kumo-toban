"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { MessageSquare, Search } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { docIconHueClass, getDocIcon } from "@/components/documents/document-ads";
import { IssueRow } from "@/components/issues/issue-row";
import { issueRows } from "@/components/issues/issue-rows";
import { IssueSearchInput } from "@/components/issues/issue-search-input";
import { useIssueParams } from "@/components/issues/use-issue-params";
import { useIssueOrder } from "@/components/keyboard-navigation-context";
import { PageHeader } from "@/components/page-header";
import { ProjectStatusMark } from "@/components/projects/project-status-mark";
import { EmptyState } from "@/components/ui/empty-state";
import { GroupHeading } from "@/components/ui/group-heading";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { peopleById } from "@/lib/crew";
import { shortDate } from "@/lib/date-utils";
import { PROJECT_STATUSES } from "@/lib/projects";
import { cn } from "@/lib/utils";

const LIMIT = 50;
const FIRST = 10;
const COVERS = "Issues by title or ID, projects and documents by name, and comments by what they say.";

// Lines up with IssueRow, which starts with room for a checkbox.
const ROW =
  "flex h-9 w-full cursor-pointer items-center gap-2.5 pr-5 pl-[38px] text-left text-[13px] transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";
const SIDE = "max-w-48 shrink-0 truncate text-xs text-muted-foreground";

/** What was found last stays up while the next search runs. */
function useLast<T>(found: T | undefined): T | undefined {
  const [last, setLast] = React.useState(found);
  if (found !== undefined && found !== last) setLast(found);
  return found ?? last;
}

type Section = "issues" | "projects" | "documents" | "comments";

export default function SearchPage() {
  const { workspaceId, slug } = useWorkspace();
  const { search, updateParams, selectedIssueId, openIssue } = useIssueParams();

  const query = search.trim();
  const args = query ? { workspaceId, query, limit: LIMIT } : "skip";
  const issues = useQuery(api.search.searchIssues, args);
  const projects = useQuery(api.search.searchProjects, args);
  const documents = useQuery(api.search.searchDocuments, args);
  const comments = useQuery(api.search.searchComments, args);
  const isSearching = !issues || !projects || !documents || !comments;
  const found = { issues: useLast(issues) ?? [], projects: useLast(projects) ?? [], documents: useLast(documents) ?? [], comments: useLast(comments) ?? [] };
  const members = useQuery(api.members.list, { workspaceId });

  // How much of each part shows. Without an entry: the first few.
  const [shown, setShown] = React.useState<Partial<Record<Section, "none" | "all">>>({});
  const cut = <T,>(section: Section, rows: T[]) => rows.slice(0, shown[section] === "all" ? LIMIT : shown[section] === "none" ? 0 : FIRST);

  const issuesShown = cut("issues", issueRows(found.issues, peopleById(members)));
  useIssueOrder(query ? issuesShown : []);

  const part = (section: Section, label: string, children: React.ReactNode[]) => {
    const count = found[section].length;
    if (count === 0) return null;
    const isOpen = shown[section] !== "none";
    return (
      <section aria-label={label}>
        <GroupHeading
          label={label}
          count={count === LIMIT ? `${LIMIT}+` : count}
          isOpen={isOpen}
          onToggle={() => setShown({ ...shown, [section]: isOpen ? "none" : undefined })}
          className="sticky top-0 z-10"
        />
        <div className="divide-y border-b empty:hidden">{children}</div>
        {isOpen && children.length < count && (
          <button type="button" onClick={() => setShown({ ...shown, [section]: "all" })} className={cn(ROW, "border-b text-muted-foreground")}>
            {count === LIMIT ? `Show the first ${LIMIT}` : `Show all ${count}`}
          </button>
        )}
      </section>
    );
  };

  const isEmpty = Object.values(found).every((rows) => rows.length === 0);

  return (
    <div className="@container flex min-w-0 flex-1 flex-col">
      <PageHeader
        title="Search"
        beside={
          <IssueSearchInput
            autoFocus
            value={search}
            onChange={(q) => updateParams({ q: q || null })}
            placeholder="Search this workspace"
            ariaLabel="Search this workspace"
            className="ml-2 min-w-32 max-w-md flex-1"
          />
        }
      />
      {!query ? (
        <EmptyState icon={Search} title="Find anything in this workspace" description={COVERS} className="flex-1" />
      ) : isEmpty && isSearching ? (
        <div aria-label="Searching" className="flex flex-col gap-1 p-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : isEmpty ? (
        <EmptyState icon={Search} title={`Nothing found for "${query}"`} description={`This looks at: ${COVERS.charAt(0).toLowerCase()}${COVERS.slice(1)}`} className="flex-1" />
      ) : (
        <div aria-busy={isSearching}>
          {part(
            "issues",
            "Issues",
            issuesShown.map((issue) => (
              <IssueRow key={issue._id} issue={issue} isSelected={issue._id === selectedIssueId} onClick={() => openIssue(issue._id)} showTeam showStatusName />
            )),
          )}
          {part(
            "projects",
            "Projects",
            cut("projects", found.projects).map((project) => (
              <Link key={project._id} href={`/${slug}/projects/${project._id}` as any} className={ROW}>
                <ProjectStatusMark status={project.status} />
                <span className="min-w-0 flex-1 truncate font-medium">{project.name}</span>
                <span className={SIDE}>{PROJECT_STATUSES[project.status]}</span>
              </Link>
            )),
          )}
          {part(
            "documents",
            "Documents",
            cut("documents", found.documents).map((document) => {
              const Icon = getDocIcon(document.mimeType);
              return (
                <a key={document._id} href={document.driveUrl} target="_blank" rel="noreferrer" title="Open in Google Drive" className={ROW}>
                  <Icon aria-hidden className={cn("size-4 shrink-0", docIconHueClass(document.mimeType))} />
                  <span className="min-w-0 flex-1 truncate font-medium">{document.name}</span>
                  <span className={SIDE}>{document.folderName}</span>
                </a>
              );
            }),
          )}
          {part(
            "comments",
            "Comments",
            cut("comments", found.comments).map((comment) => (
              <button key={comment._id} type="button" onClick={() => openIssue(comment.issueId)} className={ROW}>
                <MessageSquare aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="w-[4.5rem] shrink-0 truncate text-xs text-muted-foreground tabular-nums @max-lg:hidden">{comment.issueIdentifier}</span>
                <span className="min-w-0 flex-1 truncate">{comment.snippet}</span>
                <span className={cn(SIDE, "@max-xl:hidden")}>{comment.authorName}</span>
                <span className="w-16 shrink-0 text-right text-xs text-muted-foreground @max-lg:w-auto">{shortDate(comment._creationTime)}</span>
              </button>
            )),
          )}
        </div>
      )}
    </div>
  );
}
