"use client";

import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getErrorMessage } from "@/lib/utils";

/** Connects a service with a token someone makes there, and says how to make it. */
export function ConnectWithToken({
  service,
  label,
  placeholder,
  steps,
  onConnect,
}: {
  service: string;
  label: string;
  placeholder: string;
  steps: React.ReactNode[];
  onConnect: (token: string) => Promise<unknown>;
}) {
  const [token, setToken] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onConnect(token.trim());
    } catch (error) {
      toast.error(getErrorMessage(error, `Failed to connect ${service}`));
      setIsSaving(false);
    }
  }

  return (
    <div className="grid gap-6">
      <ol className="divide-y border-y text-[13px]">
        {steps.map((step, index) => (
          <li key={index} className="flex gap-3 py-3">
            <span aria-hidden className="w-4 shrink-0 text-right text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            <span className="min-w-0 text-pretty">{step}</span>
          </li>
        ))}
      </ol>
      <form onSubmit={connect} className="grid gap-2">
        <Label htmlFor="service-token">{label}</Label>
        <div className="flex gap-2">
          <Input
            id="service-token"
            type="password"
            autoComplete="off"
            placeholder={placeholder}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            required
          />
          <Button type="submit" disabled={isSaving || !token.trim()}>
            {isSaving && <Loader2 className="animate-spin" />}
            Connect
          </Button>
        </div>
      </form>
    </div>
  );
}

/** The account a service is connected with. */
export function ConnectedAccount({
  service,
  picture,
  name,
  tokenPrefix,
  disconnectNote,
  onDisconnect,
}: {
  service: string;
  picture: React.ReactNode;
  name: string;
  tokenPrefix: string;
  /** What stops working, and what goes with it. */
  disconnectNote: string;
  onDisconnect: () => Promise<unknown>;
}) {
  const [isAsking, setIsAsking] = React.useState(false);

  async function disconnect() {
    try {
      await onDisconnect();
    } catch (error) {
      toast.error(getErrorMessage(error, `Failed to disconnect ${service}`));
      setIsAsking(false);
    }
  }

  return (
    <div className="flex h-14 items-center gap-3 border-y text-[13px]">
      {picture}
      <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
        <span className="truncate font-medium">{name}</span>
        <span className="shrink-0 text-muted-foreground @max-md:hidden">Token {tokenPrefix}…</span>
      </span>
      <Button variant="outline" size="sm" onClick={() => setIsAsking(true)}>
        Disconnect
      </Button>
      <ConfirmDialog
        title={`Disconnect ${service}?`}
        description={disconnectNote}
        action="Disconnect"
        open={isAsking}
        onOpenChange={setIsAsking}
        onConfirm={disconnect}
      />
    </div>
  );
}
