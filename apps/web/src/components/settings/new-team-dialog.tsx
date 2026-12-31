"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { deriveTeamIdentifier } from "@kumo-toban/backend/convex/lib/identifier";
import { ROLES, type Role } from "@kumo-toban/backend/convex/lib/roles";
import { useMutation } from "convex/react";
import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";
import { RoleCards } from "@/components/settings/role-cards";

/** The New team button and its dialog. It opens the team it made. */
export function NewTeamDialog() {
  return (
    <Dialog>
      <DialogTrigger render={<Button />}>
        <Plus />
        New team
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New team</DialogTitle>
        </DialogHeader>
        <NewTeamForm />
      </DialogContent>
    </Dialog>
  );
}

function NewTeamForm() {
  const { workspaceId, slug } = useWorkspace();
  const router = useRouter();
  const createTeam = useMutation(api.teams.create);
  const [name, setName] = React.useState("");
  /** Null follows the name. */
  const [ownShortName, setOwnShortName] = React.useState<string | null>(null);
  const [roles, setRoles] = React.useState<Role[]>(ROLES);
  const [isSaving, setIsSaving] = React.useState(false);
  const shortName = ownShortName ?? (name.trim() ? deriveTeamIdentifier(name) : "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      const teamId = await createTeam({ workspaceId, name: name.trim(), identifier: shortName, roles });
      router.push(`/${slug}/team/${teamId}/issues`);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to create the team"));
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-5">
      <div className="grid grid-cols-[minmax(0,1fr)_128px] gap-3">
        <div className="grid content-start gap-2">
          <Label htmlFor="new-team-name">Name</Label>
          <Input id="new-team-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="off" />
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="new-team-short-name">Short name</Label>
          <Input
            id="new-team-short-name"
            value={shortName}
            onChange={(e) => setOwnShortName(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
            required
            minLength={2}
            autoComplete="off"
          />
        </div>
        <p className="col-span-2 -mt-1 text-xs text-muted-foreground">
          The short name stands for the team where space is tight. It is 2 to 5 letters or digits, and cannot be changed later.
        </p>
      </div>
      <RoleCards value={roles} onChange={setRoles} />
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim() || shortName.length < 2 || roles.length === 0}>
          {isSaving && <Loader2 className="animate-spin" />}
          Create team
        </Button>
      </DialogFooter>
    </form>
  );
}
