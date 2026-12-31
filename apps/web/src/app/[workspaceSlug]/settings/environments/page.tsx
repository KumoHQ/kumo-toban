"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Doc } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Globe, Loader2, Plus, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { RowActions } from "@/components/settings/row-actions";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

type Environment = Doc<"environments">;

export default function EnvironmentsSettingsPage() {
  const { workspaceId } = useWorkspace();
  const environments = useQuery(api.environments.list, { workspaceId });
  const remove = useMutation(api.environments.remove);
  const [editing, setEditing] = React.useState<Environment | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<Environment | null>(null);

  async function handleDelete() {
    if (!deleting) return;
    try {
      await remove({ environmentId: deleting._id });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete the environment"));
    }
    setDeleting(null);
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="Environments" description="The places your product runs, such as staging. An issue's automated tests open one of them.">
        <Button onClick={() => setEditing("new")}>
          <Plus />
          New environment
        </Button>
      </SettingsHeading>

      {!environments ? (
        <Skeleton className="h-36 w-full" />
      ) : environments.length === 0 ? (
        <EmptyState icon={Globe} title="No environments yet" description="Add one to run automated tests from an issue." />
      ) : (
        <ul className="divide-y border-y">
          {environments.map((environment) => (
            <li key={environment._id} className="flex h-12 items-center gap-3 text-[13px]">
              <span className="max-w-1/2 shrink-0 truncate font-medium">{environment.name}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{environment.url}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums @max-md:hidden">
                {environment.variables.length} variable{environment.variables.length === 1 ? "" : "s"}
              </span>
              <RowActions name={environment.name} onEdit={() => setEditing(environment)} onDelete={() => setDeleting(environment)} />
            </li>
          ))}
        </ul>
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "New environment" : "Edit environment"}</DialogTitle>
          </DialogHeader>
          {editing && <EnvironmentForm environment={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        title={`Delete ${deleting?.name}?`}
        description="Tests can no longer be run on it. It cannot be undone."
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}

function EnvironmentForm({ environment, onClose }: { environment?: Environment; onClose: () => void }) {
  const { workspaceId } = useWorkspace();
  const create = useMutation(api.environments.create);
  const update = useMutation(api.environments.update);
  const [name, setName] = React.useState(environment?.name ?? "");
  const [url, setUrl] = React.useState(environment?.url ?? "");
  const [variables, setVariables] = React.useState(() => (environment?.variables ?? []).map((v) => ({ ...v, id: crypto.randomUUID() as string })));
  const [isSaving, setIsSaving] = React.useState(false);

  function change(id: string, part: { key?: string; value?: string }) {
    setVariables((all) => all.map((v) => (v.id === id ? { ...v, ...part } : v)));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    const fields = {
      name: name.trim(),
      url: url.trim(),
      variables: variables.filter((v) => v.key.trim()).map(({ key, value }) => ({ key: key.trim(), value: value.trim() })),
    };
    try {
      if (environment) await update({ environmentId: environment._id, ...fields });
      else await create({ workspaceId, ...fields });
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save the environment"));
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="environment-name">Name</Label>
        <Input id="environment-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Staging" required autoFocus autoComplete="off" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="environment-url">Web address</Label>
        <Input
          id="environment-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://staging.example.com"
          required
          autoComplete="off"
        />
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm leading-none font-medium">Variables</legend>
        <p className="mb-2 text-xs text-muted-foreground">
          What the tests may need there, such as a test login. Everyone but viewers can read the values, so keep real passwords out.
        </p>
        <div className="-mx-1 grid max-h-52 gap-2 overflow-y-auto px-1 py-0.5 empty:hidden">
          {variables.map((v, index) => (
            <div key={v.id} className="flex items-center gap-2">
              <Input
                aria-label={`Name of variable ${index + 1}`}
                value={v.key}
                onChange={(e) => change(v.id, { key: e.target.value })}
                placeholder="NAME"
                autoFocus={!v.key && !v.value}
                className="font-mono text-xs"
              />
              <Input
                aria-label={`Value of variable ${index + 1}`}
                value={v.value}
                onChange={(e) => change(v.id, { value: e.target.value })}
                placeholder="Value"
                className="font-mono text-xs"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${v.key || `variable ${index + 1}`}`}
                title="Remove"
                onClick={() => setVariables((all) => all.filter((other) => other.id !== v.id))}
              >
                <X />
              </Button>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() => setVariables((all) => [...all, { id: crypto.randomUUID(), key: "", value: "" }])}
        >
          <Plus />
          Add variable
        </Button>
      </fieldset>
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim() || !url.trim()}>
          {isSaving && <Loader2 className="animate-spin" />}
          {environment ? "Save" : "Add environment"}
        </Button>
      </DialogFooter>
    </form>
  );
}
