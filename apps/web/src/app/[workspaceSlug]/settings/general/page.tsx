"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { PictureField } from "@/components/settings/picture-field";
import { DANGER_ZONE_CARD_CLASS } from "@/components/settings/settings-ads";
import { SettingsAction, SettingsHeading } from "@/components/settings/settings-heading";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

export default function GeneralSettingsPage() {
  const { workspace, workspaceId, role } = useWorkspace();
  const getUploadUrl = useMutation(api.workspaces.generateLogoUploadUrl);
  const saveLogo = useMutation(api.workspaces.saveLogo);
  const removeLogo = useMutation(api.workspaces.removeLogo);

  return (
    <div className="grid grid-cols-1 gap-8">
      <SettingsHeading title="General" description="The workspace's name, picture and web address." />
      <div className="grid gap-6">
        <PictureField
          label="Workspace picture"
          hasPicture={!!workspace.logoUrl}
          getUploadUrl={() => getUploadUrl({ workspaceId })}
          onSave={(storageId) => saveLogo({ workspaceId, storageId })}
          onRemove={() => removeLogo({ workspaceId })}
        >
          <Avatar className="size-14 rounded-xl after:rounded-xl">
            {workspace.logoUrl && <AvatarImage src={workspace.logoUrl} className="rounded-xl" />}
            <AvatarFallback className="rounded-xl bg-sidebar-primary text-xl font-semibold text-sidebar-primary-foreground">
              {workspace.name.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        </PictureField>
        <NameForm />
      </div>
      <Visibility />
      {role === "owner" && (
        <Card className={DANGER_ZONE_CARD_CLASS}>
          <CardHeader>
            <CardTitle>Delete this workspace</CardTitle>
            <CardDescription>Its teams, projects and issues go with it.</CardDescription>
          </CardHeader>
          <CardContent>
            <DeleteWorkspace />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function NameForm() {
  const { workspace, workspaceId } = useWorkspace();
  const update = useMutation(api.workspaces.update);
  const [name, setName] = React.useState(workspace.name);
  const [slug, setSlug] = React.useState(workspace.slug);
  const [isSaving, setIsSaving] = React.useState(false);
  const isChanged = name.trim() !== workspace.name || slug !== workspace.slug;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      await update({ workspaceId, name: name.trim(), slug });
      toast.success("Workspace saved"); // WorkspaceProvider follows a new web address
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save the workspace"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-5">
      <div className="grid gap-4 @md:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor="workspace-name">Name</Label>
          <Input id="workspace-name" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="workspace-slug">Web address</Label>
          <Input
            id="workspace-slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
            aria-describedby="workspace-slug-note"
            required
          />
          <p id="workspace-slug-note" className="text-xs text-muted-foreground">
            {slug === workspace.slug
              ? "The part of every link after the site's name. Lowercase letters, digits and hyphens."
              : "Links to this workspace that people already have will stop working."}
          </p>
        </div>
      </div>
      <Button type="submit" disabled={isSaving || !isChanged || !name.trim() || !slug} className="justify-self-start">
        {isSaving && <Loader2 className="animate-spin" />}
        Save changes
      </Button>
    </form>
  );
}

/** Whether the workspace shows on the dashboard over all of them. */
function Visibility() {
  const router = useRouter();
  const { workspace, workspaceId } = useWorkspace();
  const user = useQuery(api.auth.getCurrentUser);
  const archive = useMutation(api.workspaces.archive);
  const unarchive = useMutation(api.workspaces.unarchive);
  const setHidden = useMutation(api.workspaces.setHiddenFromDashboard);
  const [isBusy, setIsBusy] = React.useState(false);

  async function run(change: () => Promise<unknown>, done: string, failure: string) {
    setIsBusy(true);
    try {
      await change();
      toast.success(done);
    } catch (error) {
      toast.error(getErrorMessage(error, failure));
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="divide-y border-y">
      {workspace.isArchived ? (
        <SettingsAction title="This workspace is archived" description="It is off the dashboard until you bring it back.">
          <Button
            variant="outline"
            disabled={isBusy}
            onClick={() => run(() => unarchive({ workspaceId }), "Workspace is back", "Failed to bring the workspace back")}
          >
            Bring back
          </Button>
        </SettingsAction>
      ) : (
        <SettingsAction title="Archive this workspace" description="Takes finished work off the dashboard. Nothing is deleted, and you can bring it back.">
          <Button
            variant="outline"
            disabled={isBusy}
            onClick={() =>
              run(
                async () => {
                  await archive({ workspaceId });
                  router.push("/");
                },
                "Workspace archived",
                "Failed to archive the workspace",
              )
            }
          >
            Archive
          </Button>
        </SettingsAction>
      )}
      {user?.platformRole === "superadmin" && (
        <SettingsAction
          title={workspace.hiddenFromDashboard ? "Private on the dashboard" : "Shown on the dashboard"}
          description={
            workspace.hiddenFromDashboard
              ? "Only superadmins and this workspace's members see it there."
              : "Everyone with the dashboard sees it there. Hide it from all but superadmins and this workspace's members."
          }
        >
          <Button
            variant="outline"
            disabled={isBusy}
            onClick={() =>
              run(
                () => setHidden({ workspaceId, hidden: !workspace.hiddenFromDashboard }),
                workspace.hiddenFromDashboard ? "Shown on the dashboard" : "Hidden from the dashboard",
                "Failed to change who sees the workspace",
              )
            }
          >
            {workspace.hiddenFromDashboard ? "Show" : "Hide"}
          </Button>
        </SettingsAction>
      )}
    </div>
  );
}

function DeleteWorkspace() {
  const router = useRouter();
  const { workspace, workspaceId } = useWorkspace();
  const remove = useMutation(api.workspaces.remove);
  const [typed, setTyped] = React.useState("");
  const [isDeleting, setIsDeleting] = React.useState(false);

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await remove({ workspaceId });
      toast.success("Workspace deleted");
      router.push("/");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete the workspace"));
      setIsDeleting(false);
    }
  }

  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" className="text-destructive hover:text-destructive" />}>Delete workspace</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {workspace.name}?</DialogTitle>
          <DialogDescription>This deletes the workspace for everyone in it, with its teams, projects and issues. It cannot be undone.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor="delete-workspace-confirm">Type {workspace.slug} to confirm</Label>
          <Input id="delete-workspace-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" disabled={typed !== workspace.slug || isDeleting} onClick={handleDelete}>
            {isDeleting && <Loader2 className="animate-spin" />}
            Delete workspace
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
