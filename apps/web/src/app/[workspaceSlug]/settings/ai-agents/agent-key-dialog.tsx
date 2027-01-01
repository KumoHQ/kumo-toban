"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useConvexConnectionState, useMutation } from "convex/react";
import { Check, Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { CopyField } from "@/components/settings/copy-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { useWorkspace } from "@/components/workspace-provider";
import { ACCESS, agentScopes, type Access } from "@/lib/ai-agents";
import { testAgentConnection } from "@/lib/test-agent-connection";
import { getErrorMessage } from "@/lib/utils";

/** Mounted only while open. Never put the secret into the config, URL or storage. */
export function AgentKeyDialog({ mode, client, endpoint, onClose }: {
  mode: "create" | "test";
  client: string;
  endpoint: string;
  onClose: () => void;
}) {
  const { workspace, workspaceId } = useWorkspace();
  const create = useMutation(api.apiKeys.create);
  const revoke = useMutation(api.apiKeys.revoke);
  const { isWebSocketConnected } = useConvexConnectionState();
  const pending = React.useRef<ReturnType<typeof create> | null>(null);
  const [access, setAccess] = React.useState<Access>("read");
  const [name, setName] = React.useState(client);
  const [secret, setSecret] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [verified, setVerified] = React.useState(false);
  const creating = mode === "create" && !secret;
  const offline = creating && !isWebSocketConnected;
  const keyHeading = React.useRef<HTMLHeadingElement>(null);

  // Convex can finish a queued mutation after dismissal or route navigation.
  // Own its result until the one-time key actually reaches the DOM.
  React.useLayoutEffect(() => {
    return () => {
      const request = pending.current;
      pending.current = null;
      if (!request) return;
      void request.then(async ({ apiKeyId, keyPrefix }) => {
        try {
          await revoke({ apiKeyId });
        } catch {
          toast.error(`Couldn’t revoke the unused key ${keyPrefix}… Check Settings → API keys.`);
        }
      }, () => { /* Creation failed, so there is nothing to revoke. */ });
    };
  }, [revoke]);

  React.useLayoutEffect(() => {
    if (mode === "create" && !creating && keyHeading.current) {
      pending.current = null;
      keyHeading.current.focus();
    }
  }, [mode, creating]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || offline || pending.current) return;
    setBusy(true);
    setError(null);
    setVerified(false);
    try {
      if (creating) {
        const request = create({ workspaceId, name: name.trim(), scopes: agentScopes(access) });
        pending.current = request;
        const { key } = await request;
        if (pending.current === request) setSecret(key);
      } else {
        const failure = await testAgentConnection(endpoint, secret.trim(), workspaceId);
        setError(failure);
        setVerified(failure === null);
      }
    } catch (err) {
      pending.current = null;
      setError(creating ? getErrorMessage(err, "Couldn’t create the key. Try again.") : "Couldn’t test the connection. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <form onSubmit={submit} className="grid min-w-0 grid-cols-1 gap-5 text-sm [overflow-wrap:anywhere]">
          {creating ? (
            <>
              <DialogHeader>
                <DialogTitle>New agent key</DialogTitle>
                <DialogDescription>This key works only in {workspace.name}. Your agent acts with your access there.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2">
                <Label htmlFor="agent-key-name">Key name</Label>
                <Input id="agent-key-name" value={name} onChange={(e) => setName(e.target.value)} disabled={busy} autoComplete="off" required />
              </div>
              <fieldset className="grid min-w-0 gap-2" disabled={busy}>
                <legend className="mb-2 font-medium">Access</legend>
                <Segmented label="Key access" options={ACCESS} value={access} onChange={setAccess} />
                <p className="text-[13px] text-muted-foreground" aria-live="polite">
                  Reads issues, teams, projects, labels and members.
                  {access === "developer" && " Also lets the agent create, edit and delete issues and comments."}
                </p>
              </fieldset>
              {(busy || offline) && (
                <p role="status" className="text-[13px] text-muted-foreground">
                  {busy
                    ? "Waiting for the server. If you close now, Toban will request revocation of any key created."
                    : "Waiting for a connection. You can create a key once you’re back online."}
                </p>
              )}
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle ref={keyHeading} tabIndex={-1} className="w-fit rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  {mode === "create" ? "Copy your key now" : "Test connection"}
                </DialogTitle>
                <DialogDescription>
                  {mode === "create" && "This is the only time you’ll see the key. Save it securely. "}
                  Test whether the key can see {workspace.name} from this browser.
                </DialogDescription>
              </DialogHeader>
              <div className="grid min-w-0 gap-2">
                {mode === "create" ? (
                  <CopyField label="API key" value={secret} />
                ) : (
                  <>
                    <Label htmlFor="agent-key">API key</Label>
                    <Input
                      id="agent-key"
                      type="password"
                      autoComplete="off"
                      placeholder="km_…"
                      required
                      disabled={busy}
                      value={secret}
                      onChange={(e) => {
                        setSecret(e.target.value);
                        setError(null);
                        setVerified(false);
                      }}
                    />
                  </>
                )}
                <p className="text-xs text-muted-foreground">Sends the key only to <code>{endpoint}</code> to run <code>list_workspaces</code>.</p>
              </div>
            </>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {verified && (
            <p role="status" className="flex items-start gap-2">
              <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
              Workspace access verified. Ask your agent to run list_workspaces to check its own connection.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant={verified ? "default" : "outline"} onClick={onClose}>
              {creating || (mode === "test" && !verified) ? "Cancel" : "Done"}
            </Button>
            {!verified && (
              <Button type="submit" disabled={busy || offline || !(creating ? name : secret).trim()}>
                {busy && <Loader2 className="animate-spin" />}
                {creating ? "Create key" : "Test connection"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
