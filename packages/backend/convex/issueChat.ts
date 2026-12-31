"use node";

/**
 * Issue AI chat — response generation action.
 *
 * This file runs in the Node.js runtime (required for external API calls
 * and AI SDK streaming). Queries and mutations are in issueChatQueries.ts.
 */

import { v } from "convex/values";
import { createTool } from "@convex-dev/agent";
import { z } from "zod";

import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { issueAgent, buildSystemPrompt, githubApiFetch, repoFilePath } from "./issueAgent";

// ─── Internal Actions ──────────────────────────────────────────────────────

/**
 * Generate AI response with full issue context and tools.
 */
export const generateResponseAsync = internalAction({
  args: {
    threadId: v.string(),
    issueId: v.id("issues"),
    promptMessageId: v.string(),
    userId: v.id("users"),
    // Retry counter for transient model-stream failures (see catch below).
    attempt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // 1. Assemble issue context
    const context = await ctx.runQuery(
      internal.issueChatQueries.getIssueContext,
      { issueId: args.issueId, userId: args.userId },
    );

    // 2. Get GitHub token (if available)
    let githubToken: string | null = null;
    const tokenRecord = await ctx.runQuery(
      internal.githubTokens.getTokenInternal,
      { workspaceId: context.issue.workspaceId as Id<"workspaces"> },
    );
    if (tokenRecord) {
      githubToken = tokenRecord.token;
    }

    // 3. Fetch top-level repo trees for context
    const repoTrees: Record<string, string> = {};
    if (githubToken) {
      for (const repo of context.repos) {
        try {
          type TreeResponse = {
            tree: { path: string; type: string }[];
          };
          const tree = await githubApiFetch<TreeResponse>(
            `/repos/${repo.fullName}/git/trees/${repo.defaultBranch}`,
            githubToken,
          );
          repoTrees[repo.fullName] = tree.tree
            .map(
              (t: { path: string; type: string }) =>
                `${t.type === "tree" ? "d" : "f"} ${t.path}`,
            )
            .join("\n");
        } catch {
          // Skip if tree fetch fails
        }
      }
    }

    // 4. Build system prompt
    const systemPrompt = buildSystemPrompt(context, repoTrees);

    // 5. Build tools with closure over context
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools: Record<string, any> = {};

    // GitHub tools (only if token available)
    if (githubToken) {
      const token = githubToken;

      tools.listRepoFiles = createTool({
        description:
          "List files and directories in a GitHub repository. Use this to explore the codebase structure. " +
          "Set recursive to true to see all files (can be large). " +
          "Available repos: " +
          context.repos
            .map((r: { fullName: string }) => r.fullName)
            .join(", "),
        inputSchema: z.object({
          repoFullName: z
            .string()
            .describe("Repository full name, e.g. 'owner/repo'"),
          recursive: z
            .boolean()
            .optional()
            .describe("If true, list all files recursively"),
        }),
        execute: async (_ctx, toolArgs) => {
          const repo = context.repos.find(
            (r: { fullName: string }) => r.fullName === toolArgs.repoFullName,
          );
          if (!repo)
            return {
              error: `Repository ${toolArgs.repoFullName} is not connected to this workspace`,
            };

          type TreeApiResponse = {
            tree: { path: string; type: string; size?: number }[];
          };
          const suffix = toolArgs.recursive ? "?recursive=1" : "";
          const treeData = await githubApiFetch<TreeApiResponse>(
            `/repos/${repo.fullName}/git/trees/${repo.defaultBranch}${suffix}`,
            token,
          );
          return {
            files: treeData.tree.map(
              (t: { path: string; type: string; size?: number }) => ({
                path: t.path,
                type: t.type === "tree" ? "directory" : "file",
                size: t.size,
              }),
            ),
          };
        },
      });

      tools.readFile = createTool({
        description:
          "Read the contents of a specific file from a GitHub repository. " +
          "Returns the file content as text. Large files will be truncated.",
        inputSchema: z.object({
          repoFullName: z
            .string()
            .describe("Repository full name, e.g. 'owner/repo'"),
          path: z.string().describe("File path within the repository"),
        }),
        execute: async (_ctx, toolArgs) => {
          const repo = context.repos.find(
            (r: { fullName: string }) => r.fullName === toolArgs.repoFullName,
          );
          if (!repo)
            return {
              error: `Repository ${toolArgs.repoFullName} is not connected`,
            };

          type FileResponse = {
            content: string;
            encoding: string;
            size: number;
            name: string;
          };
          const file = await githubApiFetch<FileResponse>(
            repoFilePath(repo.fullName, toolArgs.path),
            token,
          );

          let content: string;
          if (file.encoding === "base64") {
            content = Buffer.from(file.content, "base64").toString("utf-8");
          } else {
            content = file.content;
          }

          // Truncate large files
          const MAX_CHARS = 10000;
          if (content.length > MAX_CHARS) {
            content =
              content.substring(0, MAX_CHARS) +
              "\n\n... [FILE TRUNCATED — showing first 10,000 characters]";
          }

          return {
            path: toolArgs.path,
            content,
            size: file.size,
          };
        },
      });
    }

    // Write tools (always available)
    tools.updateIssueDescription = createTool({
      description:
        "Update this issue's description with new content. " +
        "The description should be in HTML format (the editor uses TipTap). " +
        "Use this after generating an implementation plan to save it to the issue.",
      inputSchema: z.object({
        description: z
          .string()
          .describe("The new description content in HTML format"),
      }),
      execute: async (toolCtx, toolArgs) => {
        await toolCtx.runMutation(
          internal.issues.updateDescriptionFromAgent,
          {
            issueId: args.issueId,
            description: toolArgs.description,
          },
        );
        return { success: true, message: "Issue description updated" };
      },
    });

    tools.createSubIssues = createTool({
      description:
        "Create one or more sub-issues under the current issue. " +
        "Each sub-issue gets a title and optional description. " +
        "They are created in the same team with default status.",
      inputSchema: z.object({
        issues: z
          .array(
            z.object({
              title: z.string().describe("Sub-issue title"),
              description: z
                .string()
                .optional()
                .describe("Sub-issue description in HTML"),
            }),
          )
          .describe("Array of sub-issues to create"),
      }),
      execute: async (toolCtx, toolArgs) => {
        const created = [];
        for (const sub of toolArgs.issues) {
          const result = await toolCtx.runMutation(
            internal.issues.createFromAgent,
            {
              workspaceId: context.issue.workspaceId as Id<"workspaces">,
              teamId: context.issue.teamId as Id<"teams">,
              title: sub.title,
              description: sub.description,
              parentIssueId: args.issueId,
              creatorId: args.userId,
            },
          );
          created.push(result);
        }
        return {
          success: true,
          message: `Created ${created.length} sub-issue(s)`,
          issues: created,
        };
      },
    });

    tools.addChecklist = createTool({
      description:
        "Add a checklist (e.g., acceptance criteria or test cases) to this issue. " +
        "Each item has text and starts unchecked.",
      inputSchema: z.object({
        name: z
          .string()
          .describe(
            'Checklist name, e.g. "Acceptance Criteria" or "Test Cases"',
          ),
        items: z
          .array(z.string())
          .describe("Array of checklist item texts"),
      }),
      execute: async (toolCtx, toolArgs) => {
        await toolCtx.runMutation(internal.checklists.createFromAgent, {
          issueId: args.issueId,
          name: toolArgs.name,
          items: toolArgs.items.map((text: string, i: number) => ({
            id: `agent-${Date.now()}-${i}`,
            text,
            completed: false,
          })),
        });
        return {
          success: true,
          message: `Added checklist "${toolArgs.name}" with ${toolArgs.items.length} items`,
        };
      },
    });

    tools.addComment = createTool({
      description:
        "Add a comment to this issue. Use this to post implementation plans, " +
        "analysis results, or any structured content as a visible comment on the issue. " +
        "Comments appear in the Activity tab and are visible to all team members. " +
        "The body MUST be in HTML format (e.g. <h3>, <p>, <ul>, <li>, <strong>, <code>, <pre>).",
      inputSchema: z.object({
        body: z
          .string()
          .describe(
            "Comment body in HTML format. Use <h3> for headings, <p> for paragraphs, " +
              "<ul>/<li> for lists, <strong> for bold, <code> for inline code, " +
              "<pre><code> for code blocks. Do NOT use markdown.",
          ),
      }),
      execute: async (toolCtx, toolArgs) => {
        await toolCtx.runMutation(internal.comments.createFromAgent, {
          issueId: args.issueId,
          workspaceId: context.issue.workspaceId as Id<"workspaces">,
          authorId: args.userId,
          body: toolArgs.body,
        });
        return { success: true, message: "Comment added to issue" };
      },
    });

    // 6. Stream response
    try {
      await issueAgent.streamText(
        ctx,
        { threadId: args.threadId },
        {
          promptMessageId: args.promptMessageId,
          system: systemPrompt,
          tools,
        },
        { saveStreamDeltas: true },
      );
    } catch (error) {
      // The model's provider occasionally closes the streaming connection mid-generation
      // (undici "TypeError: terminated") while the model is producing a long
      // tool payload. Left alone, the assistant message stays "pending" and
      // the chat looks stuck. Fail the pending message, and retry once for
      // transient errors.
      const message = error instanceof Error ? error.message : String(error);
      console.error(`issueChat.generateResponseAsync failed (attempt ${args.attempt ?? 0}):`, message);

      // The action may be torn down at any await from here on (a dangling
      // stream promise rejecting), so each step is a single call and the
      // retry is scheduled before anything else.
      const transient =
        /terminated|ECONNRESET|socket hang up|fetch failed|timed? ?out|429|5\d\d|unexpected error|Throttl|ServiceUnavailable|ModelStreamError|ModelTimeout/i.test(
          message,
        );
      const willRetry = transient && (args.attempt ?? 0) < 1;
      if (willRetry) {
        await ctx.scheduler.runAfter(3000, internal.issueChat.generateResponseAsync, {
          ...args,
          attempt: (args.attempt ?? 0) + 1,
        });
      }
      await ctx.runMutation(internal.issueChatQueries.failPendingRun, {
        threadId: args.threadId,
        error: message,
      });
    }
  },
});
