/**
 * Issue AI chat — queries and mutations.
 *
 * Separated from issueChat.ts because that file uses "use node"
 * (required for the internalAction) and Convex only allows actions
 * in Node.js runtime files.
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
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { isClaimToken } from "./lib/chatThread";
import { onlyVisible, sightOf, visibleIssueOrThrow } from "./lib/visibility";

// ─── Context Assembly ──────────────────────────────────────────────────────

/**
 * Gather all context the AI agent needs for a given issue, without the linked
 * issues that the person asking (`userId`) can't see.
 * Called by the internalAction before building the system prompt.
 */
export const getIssueContext = internalQuery({
  args: { issueId: v.id("issues"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) throw new Error("Issue not found");
    const sight = await sightOf(ctx, args.userId, issue.workspaceId);
    // Again here: they may have lost sight of it since they asked.
    if (!(await sight.issue(issue))) throw new Error("Issue not found");

    // Team
    const team = await ctx.db.get(issue.teamId);
    const identifier = issue.identifier;

    // Labels
    const issueLabelRows = await ctx.db
      .query("issueLabels")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    const labels = (
      await Promise.all(issueLabelRows.map((il) => ctx.db.get(il.labelId)))
    ).filter(Boolean);

    // Assignees
    async function resolveUserName(userId: Id<"users"> | undefined) {
      if (!userId) return null;
      const u = await ctx.db.get(userId);
      return u ? u.name : null;
    }
    const [productLead, designer, developer, qa] = await Promise.all([
      resolveUserName(issue.productLeadId ?? issue.assigneeId),
      resolveUserName(issue.designerId),
      resolveUserName(issue.developerId),
      resolveUserName(issue.qaId),
    ]);

    // Parent issue
    let parentIssue = null;
    if (issue.parentIssueId) {
      const parent = await ctx.db.get(issue.parentIssueId);
      if (parent && (await sight.issue(parent))) {
        parentIssue = {
          identifier: parent.identifier,
          title: parent.title,
        };
      }
    }

    // Sub-issues
    const subIssueRows = await ctx.db
      .query("issues")
      .withIndex("by_parent", (q) => q.eq("parentIssueId", args.issueId))
      .collect();
    const subIssues = await Promise.all(
      (await onlyVisible(subIssueRows, sight.issue)).map(async (si) => {
        return {
          identifier: si.identifier,
          title: si.title,
          status: si.status,
        };
      }),
    );

    // Related issues
    const relationRows = await ctx.db
      .query("issueRelations")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();
    const relatedIssues = await Promise.all(
      relationRows.map(async (rel) => {
        const related = await ctx.db.get(rel.relatedIssueId);
        if (!related || !(await sight.issue(related))) return null;
        return {
          identifier: related.identifier,
          title: related.title,
          type: rel.type,
        };
      }),
    );

    // Checklists
    const checklists = await ctx.db
      .query("checklists")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    // Project & milestone
    let project = null;
    let milestone = null;
    if (issue.projectId) {
      const p = await ctx.db.get(issue.projectId);
      if (p) {
        project = {
          name: p.name,
          description: p.description,
          status: p.status,
        };
      }
    }
    if (issue.milestoneId) {
      const m = await ctx.db.get(issue.milestoneId);
      if (m) {
        milestone = { name: m.name, targetDate: m.targetDate };
      }
    }

    // Connected GitHub repos
    const repos = await ctx.db
      .query("githubRepositories")
      .withIndex("by_workspace", (q) =>
        q.eq("workspaceId", issue.workspaceId),
      )
      .collect();

    return {
      issue: {
        _id: issue._id,
        identifier,
        title: issue.title,
        description: issue.description,
        type: issue.type ?? "story",
        priority: issue.priority,
        status: issue.status,
        workspaceId: issue.workspaceId,
        teamId: issue.teamId,
        agentThreadId: issue.agentThreadId,
      },
      team: team
        ? { name: team.name, identifier: team.identifier }
        : { name: "Unknown", identifier: "?" },
      assignees: { productLead, designer, developer, qa },
      labels: labels.map((l) => l!.name),
      parentIssue,
      subIssues,
      relatedIssues: relatedIssues.filter(Boolean),
      checklists: checklists.map((c) => ({
        name: c.name,
        items: c.items.map((i) => ({ text: i.text, completed: i.completed })),
      })),
      project,
      milestone,
      repos: repos.map((r) => ({
        fullName: r.fullName,
        owner: r.owner,
        name: r.name,
        language: r.language,
        defaultBranch: r.defaultBranch,
        description: r.description,
      })),
    };
  },
});

// ─── Public Queries ────────────────────────────────────────────────────────

/**
 * List messages for an issue's AI chat thread.
 */
export const listMessages = query({
  args: {
    issueId: v.id("issues"),
    threadId: v.string(),
    paginationOpts: paginationOptsValidator,
    streamArgs: vStreamArgs,
  },
  handler: async (ctx, args) => {
    const { issue } = await visibleIssueOrThrow(ctx, args.issueId);
    if (issue.agentThreadId !== args.threadId) throw new ConvexError("Chat not found");
    const paginated = await listUIMessages(ctx, components.agent, args);
    const streams = await syncStreams(ctx, components.agent, args);
    return { ...paginated, streams };
  },
});

// ─── Public Mutations ──────────────────────────────────────────────────────

/**
 * Send a message in an issue's AI chat.
 * Creates the thread on first message and links it to the issue.
 */
export const sendMessage = mutation({
  args: {
    issueId: v.id("issues"),
    prompt: v.string(),
  },
  handler: async (ctx, args) => {
    const { issue, user } = await visibleIssueOrThrow(ctx, args.issueId, { requireRole: "member" });
    if (isClaimToken(issue.agentThreadId)) {
      throw new ConvexError("An automation is working on this issue, so its AI chat is closed");
    }

    let threadId = issue.agentThreadId;

    // Create thread on first message
    if (!threadId) {
      threadId = await createThread(ctx, components.agent, {});
      await ctx.db.patch(args.issueId, { agentThreadId: threadId });
    }

    const { messageId } = await saveMessage(ctx, components.agent, {
      threadId,
      prompt: args.prompt,
    });

    // Schedule async response generation
    await ctx.scheduler.runAfter(
      0,
      internal.issueChat.generateResponseAsync,
      {
        threadId,
        issueId: args.issueId,
        promptMessageId: messageId,
        userId: user._id,
      },
    );
    // Safety net: if the action dies in a way its own catch can't handle
    // (a dangling stream promise tears the action down mid-recovery), no
    // assistant message may stay "pending" forever. Two action lifetimes.
    await ctx.scheduler.runAfter(20 * 60 * 1000, internal.issueChatQueries.reapStuckRun, { threadId });

    return { threadId, messageId };
  },
});

// ─── Run recovery ──────────────────────────────────────────────────────────

/** Convex stops an action after ten minutes. */
const LONGEST_RUN = 10 * 60 * 1000;

/**
 * Mark the run on a thread as failed, so the screen can say so instead of
 * waiting for it. One mutation, so it completes even if the calling action is
 * being torn down. `startedBefore` leaves a newer run on the thread alone.
 */
async function failRun(ctx: MutationCtx, threadId: string, error: string, startedBefore = Infinity): Promise<void> {
  const { page } = await ctx.runQuery(components.agent.messages.listMessagesByThreadId, {
    threadId,
    order: "desc",
    paginationOpts: { numItems: 20, cursor: null },
  });
  const old = page.filter((m) => m._creationTime < startedBefore);
  for (const m of old) {
    if (m.status !== "pending") continue;
    // Not finalizeMessage: for an empty message whose stream was aborted it
    // re-throws the stream's error instead of recording the failure.
    await ctx.runMutation(components.agent.messages.updateMessage, {
      messageId: m._id,
      patch: { status: "failed", error },
    });
  }
  // It stopped before its first message, so leave one for the screen to show.
  if (old[0] && old[0] === page[0] && old[0].message?.role === "user") {
    await saveMessage(ctx, components.agent, {
      threadId,
      promptMessageId: old[0]._id,
      message: { role: "assistant", content: [] },
      metadata: { status: "failed", error },
    });
  }
}

export const failPendingRun = internalMutation({
  args: { threadId: v.string(), error: v.string() },
  handler: async (ctx, args): Promise<void> => failRun(ctx, args.threadId, args.error),
});

/** Watchdog scheduled at send time, for both chats. A no-op when the run finished normally. */
export const reapStuckRun = internalMutation({
  args: { threadId: v.string() },
  handler: async (ctx, args): Promise<void> => failRun(ctx, args.threadId, "The run timed out", Date.now() - LONGEST_RUN),
});
