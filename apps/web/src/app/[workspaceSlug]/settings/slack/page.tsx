"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useAction, useMutation, useQuery } from "convex/react";
import { Slack } from "lucide-react";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { ConnectedAccount, ConnectWithToken } from "@/components/settings/token-connection";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";

export default function SlackSettingsPage() {
  const { workspaceId } = useWorkspace();
  const connection = useQuery(api.slackTokens.get, { workspaceId });
  const saveToken = useAction(api.slackTokens.saveToken);
  const removeToken = useMutation(api.slackTokens.remove);

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="Slack" description="Lets AI agents attach files people share in your Slack to issues and comments here." />
      {connection === undefined ? (
        <Skeleton className="h-36 w-full" />
      ) : connection ? (
        <div className="grid gap-3">
          <ConnectedAccount
            service="Slack"
            picture={<Slack aria-hidden className="size-5 shrink-0" />}
            name={connection.teamName}
            tokenPrefix={connection.tokenPrefix}
            disconnectNote="Agents can no longer attach files from it. Files already on issues stay."
            onDisconnect={() => removeToken({ workspaceId })}
          />
          <p className="text-[13px] text-muted-foreground">
            Agents reach only the channels the app has been added to. Type <code>/invite @app-name</code> in a channel to add it.
          </p>
        </div>
      ) : (
        <ConnectWithToken
          service="Slack"
          label="Bot User OAuth Token"
          placeholder="xoxb-…"
          steps={[
            "At api.slack.com/apps, create an app from scratch in your Slack workspace.",
            <>
              Under OAuth &amp; Permissions, add the bot token scopes <code>files:read</code>, <code>channels:history</code> and{" "}
              <code>groups:history</code>. Then install the app.
            </>,
            <>
              Type <code>/invite @app-name</code> in each channel where people share files.
            </>,
            <>
              Copy the Bot User OAuth Token, which starts with <code>xoxb-</code>, and paste it here.
            </>,
          ]}
          onConnect={(token) => saveToken({ workspaceId, token })}
        />
      )}
    </div>
  );
}
