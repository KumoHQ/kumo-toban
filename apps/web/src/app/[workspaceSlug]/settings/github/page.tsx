"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useAction, useMutation, useQuery } from "convex/react";
import { Github, Loader2, Lock, X } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { SettingsHeading } from "@/components/settings/settings-heading";
import { ConnectedAccount, ConnectWithToken } from "@/components/settings/token-connection";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { getErrorMessage } from "@/lib/utils";

export default function GitHubSettingsPage() {
  const { workspaceId } = useWorkspace();
  const connection = useQuery(api.githubTokens.get, { workspaceId });
  const saveToken = useAction(api.githubActions.saveToken);
  const removeToken = useMutation(api.githubTokens.remove);

  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsHeading title="GitHub" description="Lets AI agents read the code of the repositories you choose." />
      {connection === undefined ? (
        <Skeleton className="h-36 w-full" />
      ) : connection ? (
        <>
          <ConnectedAccount
            service="GitHub"
            picture={
              <Avatar size="sm">
                {connection.avatarUrl && <AvatarImage src={connection.avatarUrl} />}
                <AvatarFallback>
                  <Github className="size-3.5" />
                </AvatarFallback>
              </Avatar>
            }
            name={connection.ownerLogin}
            tokenPrefix={connection.tokenPrefix}
            disconnectNote="The repositories below come off this workspace too, and agents can no longer read them. Nothing changes on GitHub."
            onDisconnect={() => removeToken({ workspaceId })}
          />
          <Repositories />
        </>
      ) : (
        <ConnectWithToken
          service="GitHub"
          label="Personal access token"
          placeholder="ghp_…"
          steps={[
            "On GitHub, open Settings, Developer settings, Personal access tokens, Tokens (classic).",
            <>
              Generate a new classic token with the <code>repo</code> scope. It gives full control of private repositories, so choose an
              account that reaches only what agents should.
            </>,
            "Copy the token and paste it here.",
          ]}
          onConnect={(token) => saveToken({ workspaceId, token })}
        />
      )}
    </div>
  );
}

function Repositories() {
  const { workspaceId } = useWorkspace();
  const repositories = useQuery(api.githubRepositories.list, { workspaceId });
  const add = useAction(api.githubActions.addRepository);
  const remove = useMutation(api.githubRepositories.remove);
  const [address, setAddress] = React.useState("");
  const [isAdding, setIsAdding] = React.useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const [owner, repo] = address
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//, "")
      .replace(/\/$/, "")
      .replace(/\.git$/, "")
      .split("/");
    if (!owner || !repo) {
      toast.error("Write it as owner/repository, or paste its link");
      return;
    }
    setIsAdding(true);
    try {
      await add({ workspaceId, owner, repo });
      setAddress("");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to add the repository"));
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <section aria-labelledby="repositories" className="mt-2">
      <h2 id="repositories" className="text-sm font-semibold">
        Repositories
      </h2>
      <form onSubmit={handleAdd} className="mt-3 flex gap-2">
        <Input
          aria-label="Repository"
          placeholder="owner/repository, or its link"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          autoComplete="off"
        />
        <Button type="submit" disabled={isAdding || !address.trim()}>
          {isAdding && <Loader2 className="animate-spin" />}
          Add
        </Button>
      </form>
      {!repositories ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : repositories.length === 0 ? (
        <p className="mt-4 border-y py-6 text-[13px] text-muted-foreground">None yet. Agents cannot read any code until you add one.</p>
      ) : (
        <ul className="mt-4 divide-y border-y">
          {repositories.map((repository) => (
            <li key={repository._id} className="flex h-12 items-center gap-3 text-[13px]">
              <a
                href={repository.url}
                target="_blank"
                rel="noopener noreferrer"
                className="max-w-3/4 shrink-0 truncate font-medium underline-offset-4 hover:underline"
              >
                {repository.fullName}
              </a>
              {repository.isPrivate && (
                <span title="Private repository" className="text-muted-foreground">
                  <Lock aria-hidden className="size-3.5" />
                  <span className="sr-only">Private</span>
                </span>
              )}
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{repository.description}</span>
              <span className="shrink-0 text-muted-foreground @max-lg:hidden">
                {[repository.language, repository.defaultBranch].filter(Boolean).join(" · ")}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Take off ${repository.fullName}`}
                title="Take off this workspace"
                onClick={async () => {
                  try {
                    await remove({ repoId: repository._id });
                  } catch (error) {
                    toast.error(getErrorMessage(error, "Failed to take the repository off"));
                  }
                }}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
