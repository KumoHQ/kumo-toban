"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Plus, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { PersonLine } from "@/components/settings/person-line";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

export default function TeamMembersPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = React.use(params);
  const { workspaceId, slug } = useWorkspace();
  const team = useQuery(api.teams.getById, { teamId: teamId as Id<"teams"> });
  const everyone = useQuery(api.members.list, { workspaceId });
  const add = useMutation(api.teams.addMember);
  const remove = useMutation(api.teams.removeMember);
  if (!team) return null;

  const onTeam = new Set(team.members.map((m) => m.userId));
  const others = everyone?.filter((m) => m.user && !onTeam.has(m.userId)) ?? [];

  async function run(change: Promise<unknown>, failure: string) {
    try {
      await change;
    } catch (error) {
      toast.error(getErrorMessage(error, failure));
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading
        title="Members"
        description={
          team.isPrivate
            ? "Only these people and the workspace's admins see this team and its issues."
            : "This team is open: everyone in the workspace sees it and its issues."
        }
      >
        <Dialog>
          <DialogTrigger render={<Button />}>
            <Plus />
            Add people
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add people to {team.name}</DialogTitle>
              <DialogDescription>
                {others.length > 0 ? "Choose from the workspace, or " : "Everyone in the workspace is on this team. You can "}
                <Link href={`/${slug}/settings/members` as any} className="text-(--link) underline-offset-4 hover:underline">
                  invite someone new
                </Link>
                .
              </DialogDescription>
            </DialogHeader>
            {others.length > 0 && (
              <ul className="-mx-2 max-h-80 overflow-y-auto">
                {others.map(({ userId, user }) => (
                  <li key={userId} className="flex h-12 items-center gap-3 px-2">
                    <PersonLine user={user!} />
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Add ${user!.name ?? user!.email}`}
                      onClick={() => run(add({ teamId: team._id, userId }), "Failed to add them to the team")}
                    >
                      Add
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </DialogContent>
        </Dialog>
      </SettingsHeading>

      {team.members.length === 0 ? (
        <p className="border-y py-6 text-sm text-muted-foreground">Nobody is on this team yet.</p>
      ) : (
        <ul className="divide-y border-y">
          {team.members.map(
            ({ userId, user }) =>
              user && (
                <li key={userId} className="flex h-12 items-center gap-3">
                  <PersonLine user={user} />
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Take ${user.name ?? user.email} off the team`}
                    title="Take off the team"
                    onClick={() => run(remove({ teamId: team._id, userId }), "Failed to take them off the team")}
                  >
                    <X />
                  </Button>
                </li>
              ),
          )}
        </ul>
      )}
    </div>
  );
}
