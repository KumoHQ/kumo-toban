/**
 * Workspace AI chat — public queries and mutations.
 *
 * A chat belongs to the person who started it: `chatThreads` says whose it is,
 * and every function that takes a thread checks it with `ownThread`.
 */

import { ConvexError, v } from "convex/values";
import {
  createThread,
  listUIMessages,
  saveMessage,
  syncStreams,
  vStreamArgs,
} from "@convex-dev/agent";
import { paginationOptsValidator } from "convex/server";

import { components, internal } from "./_generated/api";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { getAuthenticatedUser, withWorkspaceAccess } from "./lib/auth";

/**
 * The caller's own chat. A chat of someone else's, or of a workspace they have
 * left, throws the same "Chat not found" as a missing one.
 */
async function ownThread(ctx: QueryCtx | MutationCtx, threadId: string): Promise<Doc<"chatThreads">> {
  const user = await getAuthenticatedUser(ctx);
  const thread = await ctx.db
    .query("chatThreads")
    .withIndex("by_thread", (q) => q.eq("threadId", threadId))
    .unique();
  if (thread?.userId !== user._id) throw new ConvexError("Chat not found");
  await withWorkspaceAccess(ctx, thread.workspaceId);
  return thread;
}

/** Have the AI answer a message, and stop waiting for it if it dies without a word. */
async function scheduleAnswer(ctx: MutationCtx, thread: Pick<Doc<"chatThreads">, "threadId" | "workspaceId" | "userId">, promptMessageId: string) {
  const { threadId, workspaceId, userId } = thread;
  await ctx.scheduler.runAfter(0, internal.workspaceChatActions.generateResponseAsync, { threadId, workspaceId, userId, promptMessageId });
  await ctx.scheduler.runAfter(20 * 60 * 1000, internal.issueChatQueries.reapStuckRun, { threadId });
}

/** Whether this copy of Kumo has a key for the AI, for both this chat and the one on an issue. */
export const isAiConnected = query({
  args: {},
  handler: async (ctx) => {
    await getAuthenticatedUser(ctx);
    return Boolean(process.env.ANTHROPIC_API_KEY);
  },
});

// ─── Chats ──────────────────────────────────────────────────────────────────

/**
 * List the current user's chats in a workspace, newest first.
 */
export const listThreads = query({
  args: {
    workspaceId: v.id("workspaces"),
  },
  handler: async (ctx, args) => {
    const { user } = await withWorkspaceAccess(ctx, args.workspaceId);

    return await ctx.db
      .query("chatThreads")
      .withIndex("by_workspace_user", (q) =>
        q.eq("workspaceId", args.workspaceId).eq("userId", user._id),
      )
      .order("desc")
      .collect();
  },
});

/**
 * Delete a chat and every message in it.
 */
export const deleteThread = mutation({
  args: { threadId: v.string() },
  handler: async (ctx, args) => {
    const thread = await ownThread(ctx, args.threadId);
    await ctx.db.delete(thread._id);
    await ctx.runMutation(components.agent.threads.deleteAllForThreadIdAsync, { threadId: args.threadId });
  },
});

// ─── Messages ────────────────────────────────────────────────────────────────

/**
 * List messages in a chat.
 */
export const listMessages = query({
  args: {
    threadId: v.string(),
    paginationOpts: paginationOptsValidator,
    streamArgs: vStreamArgs,
  },
  handler: async (ctx, args) => {
    await ownThread(ctx, args.threadId);
    const paginated = await listUIMessages(ctx, components.agent, args);
    const streams = await syncStreams(ctx, components.agent, args);
    return { ...paginated, streams };
  },
});

/**
 * Ask the AI something, in one of the caller's chats or, without a
 * `threadId`, in a new one named after the question. Returns the chat.
 */
export const sendMessage = mutation({
  args: {
    workspaceId: v.id("workspaces"),
    threadId: v.optional(v.string()),
    prompt: v.string(),
  },
  handler: async (ctx, args): Promise<string> => {
    let thread: Pick<Doc<"chatThreads">, "threadId" | "workspaceId" | "userId">;
    if (args.threadId) {
      thread = await ownThread(ctx, args.threadId);
    } else {
      const { user } = await withWorkspaceAccess(ctx, args.workspaceId);
      const threadId = await createThread(ctx, components.agent, {});
      thread = { threadId, workspaceId: args.workspaceId, userId: user._id };
      await ctx.db.insert("chatThreads", { ...thread, title: args.prompt.slice(0, 100) });
    }

    const { messageId } = await saveMessage(ctx, components.agent, { threadId: thread.threadId, prompt: args.prompt });
    await scheduleAnswer(ctx, thread, messageId);
    return thread.threadId;
  },
});

/**
 * Answer the last question again after an answer failed. The AI only reads
 * here, so a second run repeats nothing. Does nothing unless the last answer failed.
 */
export const retryAnswer = mutation({
  args: { threadId: v.string() },
  handler: async (ctx, args) => {
    const thread = await ownThread(ctx, args.threadId);
    const { page } = await ctx.runQuery(components.agent.messages.listMessagesByThreadId, {
      threadId: args.threadId,
      order: "desc",
      paginationOpts: { numItems: 100, cursor: null }, // an answer is at most 60: 30 steps, each with its result
    });
    const question = page.find((m) => m.message?.role === "user");
    if (page[0]?.status !== "failed" || !question) return;
    await ctx.runMutation(components.agent.messages.deleteByIds, {
      messageIds: page.filter((m) => m.order === question.order && m.status === "failed").map((m) => m._id),
    });
    await scheduleAnswer(ctx, thread, question._id);
  },
});
