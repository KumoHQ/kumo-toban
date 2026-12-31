"use client";

import { useUIMessages } from "@convex-dev/agent/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { AiConversation, NOT_CONNECTED } from "@/components/ai/ai-conversation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/components/workspace-provider";
import { useNow } from "@/hooks/use-now";
import { shortTime } from "@/lib/date-utils";
import { cn, getErrorMessage } from "@/lib/utils";

const NEW = "new";

/** The reader's chats with the AI, and beside them the one that is open (`?chat=<thread id>`) or a new one. */
export default function AiChatPage() {
  const { workspaceId } = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const chosen = useSearchParams().get("chat");
  const now = useNow();

  const threads = useQuery(api.workspaceChat.listThreads, { workspaceId });
  const deleteThread = useMutation(api.workspaceChat.deleteThread);
  const open = threads?.find((t) => t.threadId === chosen);
  const hrefTo = (chat: string) => `${pathname}?chat=${chat}` as any;

  async function remove(threadId: string) {
    // Away from it first: its messages can't be asked for once it is gone.
    router.replace(pathname as any, { scroll: false });
    try {
      await deleteThread({ threadId });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to delete the chat"));
    }
  }

  return (
    <div className="flex h-svh min-h-0">
      <div className={cn("flex min-w-0 flex-1 flex-col lg:w-[clamp(16rem,24vw,20rem)] lg:flex-none lg:border-r", chosen && "max-lg:hidden")}>
        <PageHeader
          title="AI chat"
          actions={
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href={hrefTo(NEW)} />}>
              <Plus />
              New chat
            </Button>
          }
        />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {!threads && (
            <div aria-busy="true" aria-label="Loading your chats" className="flex flex-col gap-2 p-4">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          )}
          {threads?.length === 0 && <p className="px-5 py-4 text-[13px] text-muted-foreground">No chats yet. The ones you start show up here, and only you can see them.</p>}
          <ul>
            {threads?.map((t) => (
              <li key={t._id} className="border-b">
                <Link
                  href={hrefTo(t.threadId)}
                  aria-current={t === open ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-3 px-5 text-[13px] hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                    t === open && "bg-selected hover:bg-selected-hovered",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{shortTime(t._creationTime, now)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <section aria-label={open?.title ?? "New chat"} className={cn("flex min-w-0 flex-1 flex-col", !chosen && "max-lg:hidden")}>
        <header className="flex h-[52px] shrink-0 items-center gap-1 border-b pr-4 pl-5">
          <Button variant="ghost" size="icon-sm" className="-ml-2 lg:hidden" aria-label="Back to your chats" nativeButton={false} render={<Link href={pathname as any} />}>
            <ArrowLeft />
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium">{open?.title ?? "New chat"}</h2>
          {open && <DeleteButton key={open.threadId} onDelete={() => remove(open.threadId)} />}
        </header>
        {threads && <Chat key={open?.threadId ?? NEW} chosen={chosen} threadId={open?.threadId} onStarted={(threadId) => router.replace(hrefTo(threadId), { scroll: false })} />}
      </section>
    </div>
  );
}

/** Keyed by its chat, so the question it asks goes away with it. */
function DeleteButton({ onDelete }: { onDelete: () => Promise<void> }) {
  const [isAsking, setIsAsking] = React.useState(false);
  return (
    <>
      <Button variant="ghost" size="icon-sm" aria-label="Delete this chat" title="Delete" onClick={() => setIsAsking(true)}>
        <Trash2 />
      </Button>
      <ConfirmDialog
        title="Delete this chat?"
        description="Its questions and answers are deleted. This can't be undone."
        open={isAsking}
        onOpenChange={setIsAsking}
        onConfirm={onDelete}
      />
    </>
  );
}

function Chat({ chosen, threadId, onStarted }: { chosen: string | null; threadId?: string; onStarted: (threadId: string) => void }) {
  const { workspaceId } = useWorkspace();
  // Goes up when the reader leaves, for another chat, the list or another page.
  const timesLeft = React.useRef(0);
  React.useEffect(() => () => void (timesLeft.current += 1), [chosen]);
  const isConnected = useQuery(api.workspaceChat.isAiConnected);
  const thread = useUIMessages(api.workspaceChat.listMessages, threadId ? { threadId } : "skip", { initialNumItems: 50, stream: true });
  const sendMessage = useMutation(api.workspaceChat.sendMessage);
  const retryAnswer = useMutation(api.workspaceChat.retryAnswer);

  async function retry(id: string) {
    try {
      await retryAnswer({ threadId: id });
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to try again"));
    }
  }

  return (
    <AiConversation
      thread={threadId ? thread : undefined}
      intro={{ title: "Ask about this workspace", description: "Answers come from the issues, projects and documents you can see, and from the connected code." }}
      suggestions={["What is waiting for me?", "What is overdue, and who has it?", "How is each project going?"]}
      placeholder="Ask about this workspace"
      closed={isConnected === false ? NOT_CONNECTED : undefined}
      stopped={
        <>
          The answer stopped before it finished.
          <Button variant="outline" size="sm" onClick={() => threadId && retry(threadId)}>
            Try again
          </Button>
        </>
      }
      onSend={async (prompt) => {
        const before = timesLeft.current;
        const id = await sendMessage({ workspaceId, threadId, prompt });
        if (!threadId && timesLeft.current === before) onStarted(id);
      }}
      autoFocus={window.matchMedia("(pointer: fine)").matches} // on a phone it would bring up the keyboard
      className="flex-1"
    />
  );
}
