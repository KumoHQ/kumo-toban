"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { DANGER_ZONE_CARD_CLASS } from "@/components/settings/settings-ads";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

type Team = NonNullable<FunctionReturnType<typeof api.teams.getById>>;

export default function TeamGeneralPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = React.use(params);
  const team = useQuery(api.teams.getById, { teamId: teamId as Id<"teams"> });
  if (!team) return null;

  return (
    <div className="grid grid-cols-1 gap-8">
      <SettingsHeading title={team.name} description="The team's name, and who can see its issues." />
      <GeneralForm key={team._id} team={team} />
      <Card className={DANGER_ZONE_CARD_CLASS}>
        <CardHeader>
          <CardTitle>Delete this team</CardTitle>
          <CardDescription>Its states go with it. You choose what happens to its issues.</CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteTeam team={team} />
        </CardContent>
      </Card>
    </div>
  );
}

function GeneralForm({ team }: { team: Team }) {
  const update = useMutation(api.teams.update);
  const [name, setName] = React.useState(team.name);
  const [isPrivate, setIsPrivate] = React.useState(team.isPrivate);
  const [isSaving, setIsSaving] = React.useState(false);
  const isChanged = name.trim() !== team.name || isPrivate !== team.isPrivate;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      await update({ teamId: team._id, name: name.trim(), isPrivate });
      toast.success("Team saved");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save the team"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-5">
      <div className="grid gap-4 @md:grid-cols-[minmax(0,1fr)_160px]">
        <div className="grid content-start gap-2">
          <Label htmlFor="team-name">Name</Label>
          <Input id="team-name" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="team-short-name">Short name</Label>
          <Input id="team-short-name" value={team.identifier} readOnly aria-describedby="team-short-name-note" className="bg-muted text-muted-foreground" />
          <p id="team-short-name-note" className="text-xs text-muted-foreground">
            It cannot be changed.
          </p>
        </div>
      </div>
      <div className="flex items-start gap-2.5">
        <Checkbox id="team-private" checked={isPrivate} onCheckedChange={(checked) => setIsPrivate(checked === true)} className="mt-px" />
        <div className="grid gap-1.5">
          <Label htmlFor="team-private">Private team</Label>
          <p className="text-[13px] text-muted-foreground">Only its members and the workspace&rsquo;s admins see the team and its issues.</p>
        </div>
      </div>
      <Button type="submit" disabled={isSaving || !isChanged || !name.trim()} className="justify-self-start">
        {isSaving && <Loader2 className="animate-spin" />}
        Save changes
      </Button>
    </form>
  );
}

function DeleteTeam({ team }: { team: Team }) {
  const router = useRouter();
  const { workspaceId, slug } = useWorkspace();
  const teams = useQuery(api.teams.list, { workspaceId });
  const remove = useMutation(api.teams.remove);
  /** Where the issues go; null deletes them. */
  const [moveTo, setMoveTo] = React.useState<Id<"teams"> | null>(null);
  const [typed, setTyped] = React.useState("");
  const [isDeleting, setIsDeleting] = React.useState(false);

  const others = teams?.filter((t) => t._id !== team._id) ?? [];
  const count = `${team.issueCount} issue${team.issueCount === 1 ? "" : "s"}`;
  const target = others.find((t) => t._id === moveTo);

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await remove({ teamId: team._id, transferToTeamId: moveTo ?? undefined });
      toast.success("Team deleted");
      router.push(`/${slug}/settings/teams` as any);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete team"));
      setIsDeleting(false);
    }
  }

  if (teams && others.length === 0) {
    return <p className="text-[13px] text-muted-foreground">A workspace needs at least one team, and this is the only one.</p>;
  }

  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" className="text-destructive hover:text-destructive" />}>Delete team</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {team.name}?</DialogTitle>
          <DialogDescription>This deletes the team and its states, and takes its members off it. It cannot be undone.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {team.issueCount > 0 && (
            <div className="grid gap-2">
              <span className="text-sm font-medium">What happens to its {count}?</span>
              <Select value={moveTo ?? "delete"} onValueChange={(v) => setMoveTo(v === "delete" ? null : (v as Id<"teams">))}>
                <SelectTrigger className="w-full" aria-label="What happens to its issues">
                  <span className="truncate">{target ? `Move to ${target.name}` : "Delete them"}</span>
                </SelectTrigger>
                <SelectContent className="p-1">
                  <SelectItem value="delete">Delete them</SelectItem>
                  {others.map((t) => (
                    <SelectItem key={t._id} value={t._id}>
                      Move to {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className={moveTo ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
                {moveTo ? "They keep their keys, and go to the state where new issues start." : "Their comments and files are deleted too."}
              </p>
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="delete-team-confirm">Type {team.identifier} to confirm</Label>
            <Input id="delete-team-confirm" value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} autoComplete="off" />
          </div>
        </div>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" disabled={typed !== team.identifier || isDeleting} onClick={handleDelete}>
            {isDeleting && <Loader2 className="animate-spin" />}
            Delete team
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
