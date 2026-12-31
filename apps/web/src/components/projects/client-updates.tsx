"use client";

import * as React from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { toast } from "sonner";
import { getErrorMessage, getInitials } from "@/lib/utils";
import Markdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Copy, Check, Loader2, Sparkles } from "lucide-react";

function formatDateRange(start: number, end: number) {
  const s = new Date(start).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const e = new Date(end).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${s} to ${e}`;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? (
        <Check className="size-3.5" />
      ) : (
        <Copy className="size-3.5" />
      )}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

/** Summaries of a period for the client, written by AI. Staff only. */
export function ClientUpdates({
  projectId,
  workspaceId,
}: {
  projectId: Id<"projects">;
  workspaceId: Id<"workspaces">;
}) {
  const updates = useQuery(api.clientUpdates.list, {
    projectId,
    workspaceId,
  });
  const generate = useMutation(api.clientUpdates.generate);
  const [generating, setGenerating] = React.useState(false);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await generate({ projectId, workspaceId });
      toast.success("Update is being generated...");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to generate update"));
      setGenerating(false);
      return;
    }
    // Keep generating state briefly — useQuery will auto-update when new record arrives
    setTimeout(() => setGenerating(false), 3000);
  };

  if (updates === undefined) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-semibold">Client updates</h2>
        <Button size="sm" variant="outline" onClick={handleGenerate} disabled={generating}>
          {generating ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Sparkles className="size-3.5" />
          )}
          {generating ? "Generating…" : "Generate"}
        </Button>
      </div>

      {updates.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">AI writes one from what was done since the last. None yet.</p>
      ) : (
        <div className="space-y-3">
          {updates.map((update) => (
            <Card key={update._id} className="p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {update.generatedBy && (
                    <div className="flex items-center gap-1.5">
                      <Avatar size="sm" className="size-4">
                        {update.generatedBy.avatarUrl && (
                          <AvatarImage src={update.generatedBy.avatarUrl} />
                        )}
                        <AvatarFallback className="text-[8px]">
                          {getInitials(update.generatedBy.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span>{update.generatedBy.name}</span>
                      <span>·</span>
                    </div>
                  )}
                  <span>
                    {formatDateRange(update.periodStart, update.periodEnd)}
                  </span>
                  <span>·</span>
                  <span>
                    {update.issueStats.completed} completed,{" "}
                    {update.issueStats.created} new
                  </span>
                </div>
                <CopyButton text={update.content} />
              </div>
              <div className="prose prose-sm dark:prose-invert max-w-none text-sm">
                <Markdown>{update.content}</Markdown>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
