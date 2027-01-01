"use client";

import { Plug, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { shortDate, timeAgo } from "@/lib/date-utils";

const HOUR = 3_600_000;

type ConnectedApp = { clientId: string; name: string; returnsTo: string[]; connectedAt?: number; lastActiveAt: number };

/** The apps someone let use their account on /auth/connect. */
export default function ConnectedAppsPage() {
  // null: they could not be loaded.
  const [apps, setApps] = React.useState<ConnectedApp[] | null>();
  const [disconnecting, setDisconnecting] = React.useState<ConnectedApp | null>(null);

  async function load() {
    const { data } = await authClient.$fetch<ConnectedApp[]>("/mcp/apps").catch(() => ({ data: null }));
    setApps(data);
  }
  React.useEffect(() => {
    void load();
  }, []);

  async function disconnect() {
    if (!disconnecting) return;
    const app = disconnecting;
    const { error } = await authClient
      .$fetch("/mcp/apps/disconnect", { method: "POST", body: { clientId: app.clientId } })
      .catch(() => ({ error: true }));
    if (error) toast.error(`${app.name} could not be disconnected. Try again.`);
    else setApps((all) => all?.filter((other) => other !== app));
    // Someone can close the question and ask about another app meanwhile.
    setDisconnecting((asked) => (asked === app ? null : asked));
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="Connected apps" description="Apps you let use your account, such as Claude. They have your permissions in every workspace where you’re a member." />

      {apps === undefined ? (
        <Skeleton className="h-36 w-full" />
      ) : apps === null ? (
        <EmptyState
          icon={Plug}
          title="Your apps could not be loaded"
          description="Check your connection and try again."
          action={
            <Button variant="outline" onClick={load}>
              Try again
            </Button>
          }
        />
      ) : apps.length === 0 ? (
        <EmptyState icon={Plug} title="No connected apps" description="An app shows up here once you connect it to Kumo and allow it." />
      ) : (
        <ul className="divide-y border-y">
          {apps.map((app) => (
            <li key={app.clientId} className="flex items-center gap-3 py-2.5 text-[13px]">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate font-medium">{app.name}</span>
                <span className="truncate text-muted-foreground" title={app.returnsTo.join(", ")}>
                  {[...app.returnsTo.map((url) => url.replace(/^https?:\/\//, "")), app.connectedAt && `Connected ${shortDate(app.connectedAt)}`]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              {/* What Kumo knows is when the app last asked for an hour's access. */}
              <span className="shrink-0 text-right text-muted-foreground">
                {Date.now() - app.lastActiveAt < HOUR ? "Active in the last hour" : `Active ${timeAgo(app.lastActiveAt)}`}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Disconnect ${app.name}`} title="Disconnect" onClick={() => setDisconnecting(app)}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        title={`Disconnect ${disconnecting?.name}?`}
        description="It loses access to your account at once. You can connect it again from the app."
        action="Disconnect"
        open={!!disconnecting}
        onOpenChange={(open) => !open && setDisconnecting(null)}
        onConfirm={disconnect}
      />
    </div>
  );
}
