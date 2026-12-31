"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Link2, Loader2, Mail, UserPlus, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { CopyField } from "@/components/settings/copy-field";
import { PersonLine } from "@/components/settings/person-line";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { MemberFields } from "@/extensions/slots";
import { shortDate } from "@/lib/date-utils";
import { cn, getErrorMessage, isPlatformStaff } from "@/lib/utils";

type Member = FunctionReturnType<typeof api.members.list>[number];

/** What each access level may do. The owner's cannot be given away. */
const ACCESS = {
  viewer: { label: "Viewer", note: "Sees everything, changes nothing." },
  member: { label: "Member", note: "Creates and changes issues, projects and cycles." },
  admin: { label: "Admin", note: "Also changes these settings and invites people." },
};
type Access = keyof typeof ACCESS;

export default function MembersSettingsPage() {
  const { workspaceId } = useWorkspace();
  const members = useQuery(api.members.list, { workspaceId });
  const invitations = useQuery(api.invitations.list, { workspaceId });
  const me = useQuery(api.auth.getCurrentUser);
  const updateRole = useMutation(api.members.updateRole);
  const removeMember = useMutation(api.members.remove);
  const revoke = useMutation(api.invitations.revoke);
  const [removing, setRemoving] = React.useState<Member | null>(null);

  const pending = invitations?.filter((i) => i.status === "pending") ?? [];
  const isStaff = isPlatformStaff(me);
  const isMe = removing?.userId === me?._id;

  async function run(change: Promise<unknown>, failure: string) {
    try {
      await change;
    } catch (error) {
      toast.error(getErrorMessage(error, failure));
    }
  }

  async function handleRemove() {
    if (!removing) return;
    await run(removeMember({ workspaceId, memberId: removing._id }), "Failed to remove them");
    setRemoving(null);
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="Members" description="Everyone who can open this workspace, and what each of them may do.">
        <Dialog>
          <DialogTrigger render={<Button />}>
            <UserPlus />
            Invite people
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Invite people</DialogTitle>
              <DialogDescription>Somebody with an account joins at once. Anybody else gets an email with a link that works for 7 days.</DialogDescription>
            </DialogHeader>
            <InviteForm />
          </DialogContent>
        </Dialog>
      </SettingsHeading>

      {members ? (
        <ul className="divide-y border-y">
          {members.map((member) => {
            if (!member.user) return null;
            const name = member.user.name ?? member.user.email;
            return (
              <li key={member._id} className="flex h-12 items-center gap-3">
                <PersonLine user={member.user} />
                {isStaff && <MemberFields user={member.user} />}
                {member.role === "owner" ? (
                  <span className="w-24 shrink-0 px-2.5 text-[13px] text-muted-foreground">Owner</span>
                ) : (
                  <AccessSelect
                    label={`What ${name} may do`}
                    value={member.role}
                    onChange={(role) => run(updateRole({ workspaceId, memberId: member._id, role }), "Failed to change what they may do")}
                    size="sm"
                    className="w-24"
                  />
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${name}`}
                  title="Remove from the workspace"
                  onClick={() => setRemoving(member)}
                  className={cn(member.role === "owner" && "invisible")}
                >
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <Skeleton className="h-36 w-full" />
      )}

      {pending.length > 0 && (
        <section aria-labelledby="pending-invitations" className="mt-4">
          <h2 id="pending-invitations" className="text-sm font-semibold">
            Invitations not used yet
          </h2>
          <ul className="mt-2 divide-y border-y">
            {pending.map((invitation) => {
              const isOver = invitation.expiresAt < Date.now();
              const Icon = invitation.email ? Mail : Link2;
              return (
                <li key={invitation._id} className="flex h-12 items-center gap-3 text-[13px]">
                  <Icon aria-hidden className="mx-1 size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-medium">{invitation.email ?? "Invite link"}</span>
                  <span className="shrink-0 text-muted-foreground @max-md:hidden">{ACCESS[invitation.role].label}</span>
                  <span className={cn("shrink-0 text-muted-foreground tabular-nums", isOver && "text-destructive")}>
                    {isOver ? "Ran out" : "Works until"} {shortDate(invitation.expiresAt)}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Cancel the invitation${invitation.email ? ` of ${invitation.email}` : ""}`}
                    title="Cancel the invitation"
                    onClick={() => run(revoke({ workspaceId, invitationId: invitation._id }), "Failed to cancel the invitation")}
                  >
                    <X />
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <ConfirmDialog
        title={isMe ? "Leave this workspace?" : `Remove ${removing?.user?.name ?? removing?.user?.email}?`}
        description={`${isMe ? "You lose" : "They lose"} access at once, and the API keys ${isMe ? "you" : "they"} made for this workspace stop working. Give the issues ${isMe ? "you" : "they"} have to someone else.`}
        action={isMe ? "Leave" : "Remove"}
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        onConfirm={handleRemove}
      />
    </div>
  );
}

function InviteForm() {
  const { workspaceId } = useWorkspace();
  const invite = useMutation(api.members.invite);
  const createLink = useMutation(api.invitations.create);
  const [email, setEmail] = React.useState("");
  const [access, setAccess] = React.useState<Access>("member");
  /** The last link made, and what it lets people do. */
  const [link, setLink] = React.useState<{ url: string; access: Access } | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  async function run(change: () => Promise<unknown>, failure: string) {
    setIsSaving(true);
    try {
      await change();
    } catch (error) {
      toast.error(getErrorMessage(error, failure));
    } finally {
      setIsSaving(false);
    }
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    const to = email.trim();
    run(async () => {
      const hadAccount: Id<"workspaceMembers"> | null = await invite({ workspaceId, email: to, role: access });
      toast.success(hadAccount ? `${to} is in the workspace` : `Invitation sent to ${to}`);
      setEmail("");
    }, "Failed to invite them");
  }

  function makeLink() {
    run(async () => {
      const { token } = await createLink({ workspaceId, role: access });
      setLink({ url: `${window.location.origin}/invite/${token}`, access });
    }, "Failed to make the link");
  }

  return (
    <form onSubmit={send} className="grid gap-4">
      <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-3">
        <div className="grid content-start gap-2">
          <Label htmlFor="invite-email">Email</Label>
          <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="off" />
        </div>
        <div className="grid content-start gap-2">
          <span className="text-sm leading-none font-medium">Access</span>
          <AccessSelect label="What they may do" value={access} onChange={setAccess} className="w-full" />
        </div>
        <p className="col-span-2 -mt-1 text-xs text-muted-foreground">
          {ACCESS[access].label}: {ACCESS[access].note.charAt(0).toLowerCase() + ACCESS[access].note.slice(1)}
        </p>
      </div>
      {link && (
        <div className="grid gap-2">
          <CopyField key={link.url} label="Invite link" value={link.url} />
          <p className="text-xs text-muted-foreground">
            The first person to open it joins as {ACCESS[link.access].label.toLowerCase()}. It works once, for 7 days.
          </p>
        </div>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={isSaving} onClick={makeLink} className="sm:mr-auto">
          <Link2 />
          {link ? "Make another link" : "Make a link instead"}
        </Button>
        <Button type="submit" disabled={isSaving || !email.trim()}>
          {isSaving && <Loader2 className="animate-spin" />}
          Send invitation
        </Button>
      </DialogFooter>
    </form>
  );
}

function AccessSelect({
  label,
  value,
  onChange,
  size,
  className,
}: {
  label: string;
  value: Access;
  onChange: (access: Access) => void;
  size?: "sm";
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Access)}>
      <SelectTrigger aria-label={label} size={size} className={cn("text-[13px]", className)}>
        {ACCESS[value].label}
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="w-auto p-1">
        {Object.entries(ACCESS).map(([access, { label, note }]) => (
          <SelectItem key={access} value={access}>
            <span className="grid">
              {label}
              <span className="text-xs text-muted-foreground">{note}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
