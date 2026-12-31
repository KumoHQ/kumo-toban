"use client";

import * as React from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { toast } from "sonner";
import {
  Plus,
  X,
  ArrowRight,
  ArrowLeft,
  Link2,
  Copy,
  Search,
} from "lucide-react";
import { getErrorMessage } from "@/lib/utils";

import { useWorkspace } from "@/components/workspace-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { PriorityIcon } from "@/components/issues/priority-icon";
import { AddButton, SectionHeading } from "@/components/issues/section-heading";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";

const RELATION_TYPES = [
  { value: "blocks" as const, label: "Blocks", icon: ArrowRight },
  { value: "blocked_by" as const, label: "Blocked by", icon: ArrowLeft },
  { value: "related" as const, label: "Related to", icon: Link2 },
  { value: "duplicate" as const, label: "Duplicate of", icon: Copy },
];

type RelationType = "blocks" | "blocked_by" | "related" | "duplicate";

function relationLabel(type: string): string {
  return (
    RELATION_TYPES.find((t) => t.value === type)?.label ?? type
  );
}

export function IssueRelations({
  issueId,
  onOpenIssue,
}: {
  issueId: string;
  onOpenIssue: (issue: { _id: string; identifier: string }) => void;
}) {
  const { workspaceId } = useWorkspace();

  const relations = useQuery(api.issueRelations.listByIssue, {
    issueId: issueId as Id<"issues">,
  });

  const createRelation = useMutation(api.issueRelations.create);
  const removeRelation = useMutation(api.issueRelations.remove);

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [relationType, setRelationType] =
    React.useState<RelationType>("related");
  const [searchQuery, setSearchQuery] = React.useState("");

  // Fetch all workspace issues for search
  const allIssues = useQuery(
    api.issues.list,
    dialogOpen ? { workspaceId } : "skip"
  );

  // Filter issues for the picker
  const filteredIssues = React.useMemo(() => {
    if (!allIssues) return [];

    // Exclude the current issue and already-related issues
    const relatedIds = new Set(
      relations?.map(
        (r: { relatedIssue: { _id: string } | null }) =>
          r.relatedIssue?._id
      ) ?? []
    );

    return allIssues
      .filter(
        (i: { _id: string; identifier: string; title: string }) =>
          i._id !== issueId && !relatedIds.has(i._id)
      )
      .filter((i: { identifier: string; title: string }) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          i.identifier.toLowerCase().includes(q) ||
          i.title.toLowerCase().includes(q)
        );
      })
      .slice(0, 20);
  }, [allIssues, relations, issueId, searchQuery]);

  async function handleAddRelation(relatedIssueId: string) {
    try {
      await createRelation({
        issueId: issueId as Id<"issues">,
        relatedIssueId: relatedIssueId as Id<"issues">,
        type: relationType,
      });
      toast.success("Relation added");
      setDialogOpen(false);
      setSearchQuery("");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to add relation"));
    }
  }

  async function handleRemoveRelation(relationId: string) {
    try {
      await removeRelation({
        relationId: relationId as Id<"issueRelations">,
      });
      toast.success("Relation removed");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to remove relation"));
    }
  }

  if (!relations) return null;

  const addDialog = (trigger: React.ReactElement) => (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <DialogTrigger render={trigger} />
      <AddRelationDialogContent
        relationType={relationType}
        setRelationType={setRelationType}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        filteredIssues={filteredIssues}
        onSelect={handleAddRelation}
      />
    </Dialog>
  );

  if (relations.length === 0) return addDialog(<AddButton>Relation</AddButton>);

  return (
    <section>
      <SectionHeading title="Relations" count={relations.length}>
        {addDialog(
          <Button variant="ghost" size="icon-sm" aria-label="Add relation" title="Add relation">
            <Plus />
          </Button>,
        )}
      </SectionHeading>
      <div className="flex flex-col divide-y border-b">
        {RELATION_TYPES.flatMap(({ value, label, icon: Icon }) =>
          relations
            .filter((rel: (typeof relations)[number]) => rel.type === value)
            .map((rel: (typeof relations)[number]) =>
              rel.relatedIssue ? (
                <div key={rel._id} className="group flex min-h-9 items-center gap-2.5 text-[13px]">
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <button
                    type="button"
                    onClick={() => {
                      const { _id, identifier } = rel.relatedIssue!;
                      if (identifier) onOpenIssue({ _id, identifier });
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left underline-offset-4 hover:underline"
                  >
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {rel.relatedIssue.identifier}
                    </span>
                    <span className="truncate">{rel.relatedIssue.title}</span>
                  </button>
                  <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => handleRemoveRelation(rel._id)}
                    aria-label={`Remove the relation to ${rel.relatedIssue.identifier}`}
                    title="Remove"
                    className="-ml-3 w-0 overflow-hidden opacity-0 group-hover:ml-0 group-hover:w-6 group-hover:opacity-100 focus-visible:ml-0 focus-visible:w-6 focus-visible:opacity-100 [@media(hover:none)]:ml-0 [@media(hover:none)]:w-6 [@media(hover:none)]:opacity-100"
                  >
                    <X />
                  </Button>
                </div>
              ) : null,
            ),
        )}
      </div>
    </section>
  );
}

// ─── Add Relation Dialog Content ────────────────────────────────────────────

function AddRelationDialogContent({
  relationType,
  setRelationType,
  searchQuery,
  setSearchQuery,
  filteredIssues,
  onSelect,
}: {
  relationType: RelationType;
  setRelationType: (t: RelationType) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  filteredIssues: { _id: string; identifier: string; title: string; priority: string }[];
  onSelect: (issueId: string) => void;
}) {
  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Add relation</DialogTitle>
        <DialogDescription>
          Link this issue to another issue in the workspace.
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-3">
        <div className="grid gap-2">
          <span className="text-sm font-medium">Relation type</span>
          <Select
            value={relationType}
            onValueChange={(v) => setRelationType(v as RelationType)}
          >
            <SelectTrigger className="w-full">
              <span className="flex flex-1 text-left">
                {relationLabel(relationType)}
              </span>
            </SelectTrigger>
            <SelectContent>
              {RELATION_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value} label={t.label}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <span className="text-sm font-medium">Search issues</span>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title or identifier..."
              className="pl-8"
            />
          </div>
        </div>

        <div className="max-h-56 overflow-y-auto rounded-md border">
          {filteredIssues.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No matching issues found.
            </p>
          ) : (
            <div className="flex flex-col divide-y">
              {filteredIssues.map(
                (issue: {
                  _id: string;
                  identifier: string;
                  title: string;
                  priority: string;
                }) => (
                  <button
                    key={issue._id}
                    type="button"
                    className="flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-accent transition-colors"
                    onClick={() => onSelect(issue._id)}
                  >
                    <PriorityIcon
                      priority={issue.priority as any}
                      className="size-3.5 shrink-0"
                    />
                    <span className="tabular-nums text-xs text-muted-foreground shrink-0">
                      {issue.identifier}
                    </span>
                    <span className="truncate">{issue.title}</span>
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </div>

      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          Cancel
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  );
}
