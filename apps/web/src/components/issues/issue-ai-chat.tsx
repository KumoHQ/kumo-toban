"use client";

import { useUIMessages } from "@convex-dev/agent/react";
import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { isClaimToken } from "@kumo-toban/backend/convex/lib/chatThread";
import { useMutation, useQuery } from "convex/react";
import { AiConversation, NOT_CONNECTED } from "@/components/ai/ai-conversation";
import { useWorkspace } from "@/components/workspace-provider";

/** The AI that knows this issue and can change it. Everyone who can see the issue sees what was said. */
export function IssueAiChat({ issueId, agentThreadId }: { issueId: Id<"issues">; agentThreadId?: string }) {
  const { role } = useWorkspace();
  const isConnected = useQuery(api.workspaceChat.isAiConnected);
  const isClaimed = isClaimToken(agentThreadId);
  const threadId = isClaimed ? undefined : agentThreadId;
  const thread = useUIMessages(api.issueChatQueries.listMessages, threadId ? { issueId, threadId } : "skip", { initialNumItems: 50, stream: true });
  const sendMessage = useMutation(api.issueChatQueries.sendMessage);

  return (
    <AiConversation
      thread={threadId ? thread : undefined}
      intro={{ title: "Work on this issue with AI", description: "It reads the issue and the connected code, and can write the description, sub-issues, checklists and comments." }}
      suggestions={["Write an implementation plan", "Add a checklist of acceptance criteria", "Break this into sub-issues"]}
      placeholder="Ask about this issue, or for a change to it"
      closed={
        isClaimed
          ? { title: "An automation is working on this issue", description: "The AI chat is closed while it does." }
          : role === "viewer"
            ? { title: "Only members can ask the AI", description: "What is said here shows up for you too." }
            : isConnected === false
              ? NOT_CONNECTED
              : undefined
      }
      stopped="The answer stopped before it finished. Anything it already changed is saved. Send your message again to carry on."
      onSend={(prompt) => sendMessage({ issueId, prompt })}
      // The page around it has its own margins.
      className="max-h-[70svh] [--column:100%] [--gutter:0px]"
    />
  );
}
