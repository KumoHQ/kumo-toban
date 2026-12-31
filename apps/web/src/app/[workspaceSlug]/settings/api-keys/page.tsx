"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { EXTENSION_SCOPES } from "@kumo-toban/backend/convex/extensions/scopes";
import { useMutation, useQuery } from "convex/react";
import { Key, Loader2, Plus, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { CopyField } from "@/components/settings/copy-field";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { shortDate, timeAgo } from "@/lib/date-utils";
import { getErrorMessage } from "@/lib/utils";

/** "*" is full access. */
const SCOPES: Record<string, string> = {
  "issues:read": "Read issues",
  "issues:write": "Change issues",
  "projects:read": "Read projects",
  "projects:write": "Change projects",
  "labels:read": "Read labels",
  "labels:write": "Change labels",
  "teams:read": "Read teams",
  "members:read": "Read members",
};

const ACCESS = [
  { value: "full", label: "Everything" },
  { value: "some", label: "Only some of it" },
] as const;

function scopesText(scopes: string[]) {
  return scopes.includes("*") ? "Everything" : scopes.map((s) => SCOPES[s] ?? EXTENSION_SCOPES[s] ?? s).join(", ");
}

type ApiKey = { _id: Id<"apiKeys">; name: string };

export default function ApiKeysSettingsPage() {
  const { workspaceId } = useWorkspace();
  const workspaceKeys = useQuery(api.apiKeys.list, { workspaceId });
  const accountKeys = useQuery(api.apiKeys.listAccountLevel, {});
  const revoke = useMutation(api.apiKeys.revoke);
  const [isCreating, setIsCreating] = React.useState(false);
  const [revoking, setRevoking] = React.useState<ApiKey | null>(null);

  const keys = workspaceKeys &&
    accountKeys && [...workspaceKeys.map((k) => ({ ...k, isAccountLevel: false })), ...accountKeys.map((k) => ({ ...k, isAccountLevel: true }))];

  async function handleRevoke() {
    if (!revoking) return;
    try {
      await revoke({ apiKeyId: revoking._id });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to revoke the key"));
    }
    setRevoking(null);
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="API keys" description="Let scripts and other tools read and change this workspace through the API.">
        <Button onClick={() => setIsCreating(true)}>
          <Plus />
          New API key
        </Button>
      </SettingsHeading>

      {!keys ? (
        <Skeleton className="h-36 w-full" />
      ) : keys.length === 0 ? (
        <EmptyState icon={Key} title="No API keys yet" description="Make one for each script or tool, so that you can revoke it alone." />
      ) : (
        <ul className="divide-y border-y">
          {keys.map((key) => (
            <li key={key._id} className="flex items-center gap-3 py-2.5 text-[13px]">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex min-w-0 items-baseline gap-2.5">
                  <span className="truncate font-medium">{key.name}</span>
                  <code className="shrink-0 text-xs text-muted-foreground @max-md:hidden">{key.keyPrefix}…</code>
                </span>
                <span className="truncate text-muted-foreground" title={scopesText(key.scopes)}>
                  {key.isAccountLevel ? "All your workspaces" : "This workspace"} · {scopesText(key.scopes)}
                </span>
              </div>
              <span className="shrink-0 text-right text-muted-foreground" title={`Made ${shortDate(key._creationTime)}`}>
                {key.lastUsedAt ? `Used ${timeAgo(key.lastUsedAt)}` : "Never used"}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Revoke ${key.name}`} title="Revoke" onClick={() => setRevoking(key)}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={isCreating} onOpenChange={setIsCreating}>
        <DialogContent className="sm:max-w-md">{isCreating && <NewKey onClose={() => setIsCreating(false)} />}</DialogContent>
      </Dialog>
      <ConfirmDialog
        title={`Revoke ${revoking?.name}?`}
        description="Whatever uses this key stops working at once. It cannot be undone."
        action="Revoke"
        open={!!revoking}
        onOpenChange={(open) => !open && setRevoking(null)}
        onConfirm={handleRevoke}
      />
    </div>
  );
}

/** Asks what the key is for, then shows it once. */
function NewKey({ onClose }: { onClose: () => void }) {
  const { workspaceId } = useWorkspace();
  const create = useMutation(api.apiKeys.create);
  const user = useQuery(api.auth.getCurrentUser);
  const [name, setName] = React.useState("");
  const [access, setAccess] = React.useState<"full" | "some">("full");
  const [scopes, setScopes] = React.useState<string[]>([]);
  const [wantsAll, setWantsAll] = React.useState(false);
  const [secret, setSecret] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  const mustReachAll = access === "some" && scopes.some((s) => s in EXTENSION_SCOPES);
  const reachesAll = wantsAll || mustReachAll;
  const choices = user?.platformRole === "superadmin" ? { ...SCOPES, ...EXTENSION_SCOPES } : SCOPES;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      const { key } = await create({
        workspaceId: reachesAll ? undefined : workspaceId,
        name: name.trim(),
        scopes: access === "full" ? ["*"] : scopes,
      });
      setSecret(key);
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to make the key"));
      setIsSaving(false);
    }
  }

  if (secret) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Copy your key now</DialogTitle>
          <DialogDescription>This is the only time it is shown. Keep it where you keep passwords.</DialogDescription>
        </DialogHeader>
        <CopyField label="API key" value={secret} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form onSubmit={save} className="grid gap-5">
      <DialogHeader>
        <DialogTitle>New API key</DialogTitle>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="key-name">Name</Label>
        <Input
          id="key-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="What will use it, such as Release script"
          required
          autoFocus
          autoComplete="off"
        />
      </div>
      <div className="grid gap-2">
        <span className="text-sm leading-none font-medium">What it can reach</span>
        <Segmented label="What it can reach" value={access} options={ACCESS} onChange={setAccess} />
        {access === "some" && (
          <div className="mt-1 grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
            {Object.entries(choices).map(([scope, text]) => (
              <label key={scope} className="flex cursor-pointer items-center gap-2.5 text-[13px]">
                <Checkbox
                  checked={scopes.includes(scope)}
                  onCheckedChange={(checked) => setScopes(checked ? [...scopes, scope] : scopes.filter((s) => s !== scope))}
                />
                {text}
              </label>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-start gap-2.5">
        <Checkbox
          id="key-all-workspaces"
          checked={reachesAll}
          disabled={mustReachAll}
          onCheckedChange={(checked) => setWantsAll(checked === true)}
          className="mt-px"
        />
        <div className="grid gap-1.5">
          <Label htmlFor="key-all-workspaces">All your workspaces</Label>
          <p className="text-[13px] text-muted-foreground">
            {mustReachAll ? (
              "What you picked always covers all of them."
            ) : (
              <>
                Each call then says which one, in <code>workspace_id</code>. Otherwise the key works in this workspace only.
              </>
            )}
          </p>
        </div>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={isSaving || !name.trim() || (access === "some" && scopes.length === 0)}>
          {isSaving && <Loader2 className="animate-spin" />}
          Make key
        </Button>
      </DialogFooter>
    </form>
  );
}
