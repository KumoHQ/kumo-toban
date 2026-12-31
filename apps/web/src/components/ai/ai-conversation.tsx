"use client";

import { type UIMessage, useSmoothText } from "@convex-dev/agent/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { ArrowUp, Check, Sparkles, X } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { defaultRehypePlugins, Streamdown } from "streamdown";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/components/workspace-provider";
import { useNow } from "@/hooks/use-now";
import { busyWith, linkIssues, toolStep } from "@/lib/ai-chat";
import { cn, getErrorMessage } from "@/lib/utils";

type Said = { title: string; description: string };

/** Why there is no box to write in, where Kumo has no key for the AI. */
export const NOT_CONNECTED: Said = {
  title: "AI is not connected",
  description: "Whoever runs this copy of Kumo can connect it with ANTHROPIC_API_KEY.",
};

/** A conversation with the AI and the box to write in: a chat's on its own page, and an issue's in its AI tab. */
export function AiConversation({
  thread,
  intro,
  suggestions,
  placeholder,
  closed,
  stopped,
  onSend,
  autoFocus,
  className,
}: {
  /** What `useUIMessages` gives. Left out while nothing has been said. */
  thread?: { results: UIMessage[]; status: string; loadMore: (count: number) => void };
  /** Shown before the first message, with questions to start from. */
  intro: Said;
  suggestions: string[];
  placeholder: string;
  /** Takes the place of the box when this person can't write here. */
  closed?: Said;
  /** Shown when the last answer broke off. */
  stopped: React.ReactNode;
  onSend: (prompt: string) => Promise<unknown>;
  autoFocus?: boolean;
  className?: string;
}) {
  const now = useNow();
  const [draft, setDraft] = React.useState("");
  const [isSending, setIsSending] = React.useState(false);

  const messages = thread?.results ?? [];
  const last = messages.at(-1);
  const busy = isSending ? "Thinking" : busyWith(last, now);
  const isLoading = thread?.status === "LoadingFirstPage";

  async function send(prompt: string) {
    if (!prompt.trim() || busy || isLoading) return;
    setIsSending(true);
    try {
      await onSend(prompt.trim());
      // Not the next question, when that is being written already.
      setDraft((now) => (now === prompt ? "" : now));
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to send. Your message is still in the box."));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className={cn("flex min-h-0 flex-col [--column:720px] [--gutter:20px]", className)}>
      {/* Laid out from the bottom, so it opens at the newest message and stays with an answer as it grows. */}
      <section
        aria-label="Conversation"
        tabIndex={0} // it scrolls, and has to with the keyboard too
        className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto overscroll-contain focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        <div className="mx-auto flex min-h-full w-full max-w-(--column) shrink-0 flex-col px-(--gutter) py-6">
          {isLoading && (
            <div aria-busy="true" aria-label="Loading the chat" className="flex flex-col gap-3">
              <Skeleton className="ml-auto h-9 w-1/2" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          )}

          {!isLoading && !last && (
            <EmptyState
              icon={Sparkles}
              {...(closed ?? intro)}
              className="flex-1"
              action={
                !closed && (
                  <div className="flex max-w-lg flex-wrap justify-center gap-2">
                    {suggestions.map((s) => (
                      <Button key={s} variant="outline" size="sm" className="font-normal" disabled={!!busy} onClick={() => send(s)}>
                        {s}
                      </Button>
                    ))}
                  </div>
                )
              }
            />
          )}

          {thread?.status === "CanLoadMore" && (
            <Button variant="ghost" size="sm" className="mb-4 self-center font-normal" onClick={() => thread.loadMore(50)}>
              Show earlier messages
            </Button>
          )}
          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.key} className="not-first:mt-8 ml-auto max-w-[85%] rounded-lg bg-muted px-3 py-2 text-sm break-words whitespace-pre-wrap">
                <span className="sr-only">Question: </span>
                {message.text}
              </div>
            ) : (
              <Answer key={message.key} message={message} />
            ),
          )}

          {last?.role === "assistant" && last.status === "failed" && !busy && (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-destructive">{stopped}</div>
          )}
          <div role="status" className="mt-3 text-[13px] text-muted-foreground">
            {busy && <span className={cn(busy === "Writing" ? "sr-only" : "motion-safe:animate-pulse")}>{busy}…</span>}
            {!busy && last?.status === "success" && <span className="sr-only">Answer finished</span>}
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-(--column) shrink-0 px-(--gutter) pt-1 pb-4">
        {closed ? (
          last && (
            <p className="border-t pt-3 text-[13px] text-muted-foreground">
              {closed.title}. {closed.description}
            </p>
          )
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            <div className="relative">
              <Textarea
                autoFocus={autoFocus}
                aria-label={placeholder}
                placeholder={placeholder}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  // Enter also picks a word while Japanese and the like are being typed.
                  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  void send(draft);
                }}
                className="max-h-48 min-h-11 resize-none py-3 pr-12"
              />
              <Button type="submit" variant="outline" size="icon-sm" aria-label="Send" title="Send (Enter)" disabled={!draft.trim() || !!busy || isLoading} className="absolute right-2 bottom-2">
                <ArrowUp />
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Answers can be wrong. Check what matters.</p>
          </form>
        )}
      </div>
    </div>
  );
}

/** What the AI looked at and changed, a line each, and what it said. */
function Answer({ message }: { message: UIMessage }) {
  return (
    <div className="mt-2 flex flex-col gap-1.5 text-[13px] [.ml-auto+&]:mt-4">
      {message.parts.map((part, i) => {
        if (part.type === "text") {
          return part.text.trim() && <AnswerText key={i} text={part.text} isStreaming={message.status === "streaming"} />;
        }
        const step = toolStep(part);
        if (!step || step.state === "running") return null;
        const Icon = step.state === "failed" ? X : Check;
        return (
          <p key={i} className="flex items-start gap-2 text-muted-foreground">
            <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0 break-words">{step.text}</span>
          </p>
        );
      })}
    </div>
  );
}

function AnswerText({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  const { workspaceId, slug } = useWorkspace();
  const teams = useQuery(api.teams.list, { workspaceId });
  const [shown] = useSmoothText(text, { startStreaming: isStreaming });
  return (
    <Streamdown
      className={ANSWER}
      controls={{ table: false, mermaid: false }}
      components={COMPONENTS}
      rehypePlugins={[...Object.values(defaultRehypePlugins), [linkIssues, { slug, teamKeys: teams?.map((t) => t.identifier) ?? [] }]]}
    >
      {shown}
    </Streamdown>
  );
}

// Streamdown sets its own margins and markers, for pages of prose. These bring its lists and tables down to a chat.
const ANSWER = cn(
  "prose prose-sm my-1 max-w-none break-words dark:prose-invert",
  "[&_ul]:my-2 [&_ul]:list-outside [&_ol]:my-2 [&_ol]:list-outside [&_li]:my-0 [&_li]:py-0.5",
  "[&_[data-streamdown=table-wrapper]]:my-3 [&_[data-streamdown=table-wrapper]]:space-y-0 [&_table]:my-0 [&_td]:px-2.5! [&_td]:py-1.5! [&_th]:px-2.5! [&_th]:py-1.5!",
);

const COMPONENTS: React.ComponentProps<typeof Streamdown>["components"] = {
  a: ({ href = "", children }) =>
    href.startsWith("/") ? (
      <Link href={href as any} className="whitespace-nowrap">{children}</Link>
    ) : (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ),
  // Never loaded: a picture's address can carry off what the AI has read, and what it reads can tell it to.
  img: ({ src, alt }) => (
    <a href={typeof src === "string" ? src : undefined} target="_blank" rel="noreferrer">
      {alt || "Picture"}
    </a>
  ),
};
