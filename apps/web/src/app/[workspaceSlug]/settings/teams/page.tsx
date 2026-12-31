"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { WORKSPACE_TEMPLATES, type WorkspaceTemplate } from "@kumo-toban/backend/convex/lib/workspaceTemplates";
import { useMutation, useQuery } from "convex/react";
import { ChevronRight, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { NewTeamDialog } from "@/components/settings/new-team-dialog";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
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
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

export default function TeamsSettingsPage() {
  const { workspaceId, slug } = useWorkspace();
  const teams = useQuery(api.teams.list, { workspaceId });
  const shortNames = new Set(teams?.map((t) => t.identifier));

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="All teams" description="Each team has its own states, and an issue belongs to one team at a time.">
        <NewTeamDialog />
      </SettingsHeading>

      {teams ? (
        <ul className="divide-y border-y">
          {teams.map((team) => (
            <li key={team._id}>
              <Link
                href={`/${slug}/settings/teams/${team._id}` as any}
                className="group flex h-12 items-center gap-3 px-2 text-[13px] hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
              >
                <span
                  aria-hidden
                  className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-muted-foreground text-[11px] leading-none font-semibold text-background"
                >
                  {team.name.charAt(0).toUpperCase()}
                </span>
                <span className="truncate font-medium">{team.name}</span>
                {team.isPrivate && (
                  <span title="Private team" className="text-muted-foreground">
                    <Lock aria-hidden className="size-3.5" />
                    <span className="sr-only">Private</span>
                  </span>
                )}
                <span className="ml-auto text-muted-foreground @max-md:hidden">{team.identifier}</span>
                <span className="w-24 shrink-0 text-right text-muted-foreground tabular-nums @max-md:ml-auto">
                  {team.memberCount} member{team.memberCount === 1 ? "" : "s"}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Skeleton className="h-36 w-full" />
      )}

      <section aria-labelledby="ready-made" className="mt-4">
        <h2 id="ready-made" className="text-sm font-semibold">
          Ready-made teams
        </h2>
        <ul className="mt-2 divide-y border-y">
          {WORKSPACE_TEMPLATES.map((template) => (
            <li key={template.id} className="flex items-center gap-4 px-2 py-3 text-[13px]">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{template.name}</p>
                <p className="mt-0.5 text-muted-foreground">
                  {template.description}: {template.teams.map((t) => t.name).join(", ")}
                </p>
              </div>
              <AddTemplate template={template} missing={template.teams.filter((t) => !shortNames.has(t.identifier))} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Adds a template's teams, except those whose short name the workspace already has. */
function AddTemplate({ template, missing }: { template: WorkspaceTemplate; missing: WorkspaceTemplate["teams"] }) {
  const { workspaceId } = useWorkspace();
  const applyTemplate = useMutation(api.workspaces.applyTemplate);
  const [isOpen, setIsOpen] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  if (missing.length === 0) return <span className="shrink-0 text-muted-foreground">Added</span>;

  async function add() {
    setIsSaving(true);
    try {
      await applyTemplate({ workspaceId, templateId: template.id });
      setIsOpen(false);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to add the teams"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger render={<Button variant="outline" />}>Add</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add {missing.length === 1 ? "this team" : `these ${missing.length} teams`}?</DialogTitle>
          <DialogDescription>Each comes with its own states. Teams you already have stay as they are.</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-3 text-[13px]">
          {missing.map((team) => (
            <li key={team.identifier}>
              <p className="font-medium">
                {team.name} <span className="font-normal text-muted-foreground">{team.identifier}</span>
              </p>
              <p className="mt-0.5 text-muted-foreground">{team.workflowStates.map((s) => s.name).join(", ")}</p>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button disabled={isSaving} onClick={add}>
            {isSaving && <Loader2 className="animate-spin" />}
            Add {missing.length === 1 ? "team" : `${missing.length} teams`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
