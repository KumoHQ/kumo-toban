"use node";

/**
 * Workspace AI chat — response generation action.
 *
 * Runs in Node.js runtime (required for external API calls and AI SDK).
 * Builds the read-only tools and invokes the workspace agent.
 */

import { v, type ObjectType } from "convex/values";
import { createTool } from "@convex-dev/agent";
import { z } from "zod";

import { internal } from "./_generated/api";
import { internalAction, type ActionCtx } from "./_generated/server";
import {
  workspaceAgent,
  buildWorkspaceSystemPrompt,
} from "./workspaceAgent";
import { githubApiFetch, repoFilePath, searchRepoCode } from "./issueAgent";

// ─── Response Generation ─────────────────────────────────────────────────────

const runArgs = {
  threadId: v.string(),
  workspaceId: v.id("workspaces"),
  promptMessageId: v.string(),
  userId: v.id("users"),
};

export const generateResponseAsync = internalAction({
  args: runArgs,
  handler: async (ctx, args) => {
    try {
      await answer(ctx, args);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("workspaceChatActions.generateResponseAsync failed:", message);
      await ctx.runMutation(internal.issueChatQueries.failPendingRun, { threadId: args.threadId, error: message });
    }
  },
});

/** Answer one message, with tools that read only what the person asking may see. */
async function answer(ctx: ActionCtx, args: ObjectType<typeof runArgs>): Promise<void> {
  const reader = { workspaceId: args.workspaceId, userId: args.userId };
  const overview = await ctx.runQuery(internal.workspaceChatQueries.getWorkspaceOverview, reader);

  const systemPrompt = buildWorkspaceSystemPrompt({
    workspaceName: overview.workspace.name,
    userRole: overview.you.role,
    userName: overview.you.name,
    teamCount: overview.teams.length,
    projectCount: overview.projects.length,
    documentCount: overview.documentCount,
    connectedRepos: overview.connectedRepos.map((r) => r.fullName),
  });

  const tokenRecord = await ctx.runQuery(internal.githubTokens.getTokenInternal, { workspaceId: args.workspaceId });
  const githubToken = tokenRecord?.token ?? null;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tools: Record<string, any> = {};

  // ── Tool 1: Search Documents (RAG) ───────────────────────────────
  tools.searchDocuments = createTool({
    description:
      "Search workspace documents using semantic search. " +
      "Use this to find information in uploaded files (PDFs, docs, spreadsheets, etc.). " +
      `There are ${overview.documentCount} document(s) indexed.`,
    inputSchema: z.object({
      query: z
        .string()
        .describe("Natural language search query about document content"),
    }),
    execute: async (_ctx, toolArgs) => {
      try {
        const result = await ctx.runAction(
          internal.rag.searchDocuments,
          {
            workspaceId: args.workspaceId,
            query: toolArgs.query,
          },
        );
        if (result.count === 0) {
          return { message: "No matching documents found.", results: [] };
        }
        return { text: result.text, matchCount: result.count };
      } catch (error) {
        return { error: "Document search failed. The document index may be empty." };
      }
    },
  });

  // ── Tool 2-4: GitHub Code Tools ──────────────────────────────────
  if (githubToken && overview.connectedRepos.length > 0) {
    const token = githubToken;
    const repos = overview.connectedRepos as {
      fullName: string;
      defaultBranch: string;
      language: string;
    }[];
    const repoNames = repos.map((r) => r.fullName);

    // Helper to find repo (case-insensitive)
    const findRepo = (name: string) =>
      repos.find((r) => r.fullName.toLowerCase() === name.toLowerCase());

    tools.searchCode = createTool({
      description:
        "Search for code in connected GitHub repositories. " +
        "Use this to find implementations, functions, configurations, etc. " +
        `Connected repos: ${repoNames.join(", ")}`,
      inputSchema: z.object({
        query: z
          .string()
          .describe("Code search query (function names, keywords, etc.)"),
        repoFullName: z
          .string()
          .optional()
          .describe(
            "Optional: specific repo to search. If omitted, searches all connected repos.",
          ),
      }),
      execute: async (_ctx, toolArgs) => {
        const repo = toolArgs.repoFullName ? findRepo(toolArgs.repoFullName) : undefined;
        if (toolArgs.repoFullName && !repo) {
          return {
            error: `Repository "${toolArgs.repoFullName}" is not connected. Available repos: ${repoNames.join(", ")}`,
          };
        }

        try {
          return { files: await searchRepoCode(toolArgs.query, repo ? [repo.fullName] : repoNames, token) };
        } catch (error) {
          console.error("GitHub code search error:", error);
          return {
            error:
              "Code search failed. Try using listRepoFiles to explore the project structure instead.",
          };
        }
      },
    });

    // ── Tool 3: List Repo Files (Git Trees API) ──────────────────────
    tools.listRepoFiles = createTool({
      description:
        "List files and directories in a GitHub repository using the Git tree. " +
        "Use this to explore the project structure. Set recursive to true to see all files. " +
        `Connected repos: ${repoNames.join(", ")}`,
      inputSchema: z.object({
        repoFullName: z
          .string()
          .describe("Repository full name, e.g. 'owner/repo'"),
        recursive: z
          .boolean()
          .optional()
          .describe("If true, list all files recursively (can be large)"),
      }),
      execute: async (_ctx, toolArgs) => {
        const repo = findRepo(toolArgs.repoFullName);
        if (!repo) {
          return {
            error: `Repository "${toolArgs.repoFullName}" is not connected. Available repos: ${repoNames.join(", ")}`,
          };
        }

        try {
          type TreeResponse = {
            tree: { path: string; type: string; size?: number }[];
          };
          const suffix = toolArgs.recursive ? "?recursive=1" : "";
          const tree = await githubApiFetch<TreeResponse>(
            `/repos/${repo.fullName}/git/trees/${repo.defaultBranch}${suffix}`,
            token,
          );
          return {
            files: tree.tree.map((t) => ({
              path: t.path,
              type: t.type === "tree" ? "directory" : "file",
              size: t.size,
            })),
          };
        } catch (error) {
          console.error(`GitHub listRepoFiles error:`, error);
          return { error: `Failed to list files in ${toolArgs.repoFullName}` };
        }
      },
    });

    // ── Tool 4: Read File ──────────────────────────────────────────────
    tools.readFile = createTool({
      description:
        "Read the contents of a specific file from a GitHub repository. " +
        "Use this after listRepoFiles or searchCode to read full file contents. " +
        `Connected repos: ${repoNames.join(", ")}`,
      inputSchema: z.object({
        repoFullName: z
          .string()
          .describe("Repository full name, e.g. 'owner/repo'"),
        path: z.string().describe("File path within the repository"),
      }),
      execute: async (_ctx, toolArgs) => {
        const repo = findRepo(toolArgs.repoFullName);
        if (!repo) {
          return {
            error: `Repository "${toolArgs.repoFullName}" is not connected. Available repos: ${repoNames.join(", ")}`,
          };
        }

        try {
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

          const MAX_CHARS = 10000;
          if (content.length > MAX_CHARS) {
            content =
              content.substring(0, MAX_CHARS) +
              "\n\n... [FILE TRUNCATED — showing first 10,000 characters]";
          }

          return { path: toolArgs.path, content, size: file.size };
        } catch (error) {
          console.error(`GitHub readFile error for ${toolArgs.path}:`, error);
          return { error: `Failed to read file: ${toolArgs.path}` };
        }
      },
    });
  }

  // ── Tool 5: Find Issues ────────────────────────────────────────────
  tools.searchIssues = createTool({
    description:
      "Find issues by who has them now, status, priority, project, or words in the title. Give at least one. " +
      "Without words or a status, only open issues are returned. " +
      "Returns up to 25 issues with who has each one now, how many matched, and a note when there can be more than that.",
    inputSchema: z.object({
      query: z.string().optional().describe("Words in the issue title"),
      whoHasIt: z
        .string()
        .optional()
        .describe("Who has the issue now: \"me\" for the current user, or a person's name"),
      status: z.string().optional().describe("Status name, e.g. 'Backlog', 'In Progress', 'Done'"),
      priority: z.enum(["urgent", "high", "medium", "low", "none"]).optional(),
      project: z.string().optional().describe("Project name"),
      overdue: z.boolean().optional().describe("True for only the issues whose due date has passed"),
    }),
    execute: async (_ctx, toolArgs) =>
      await ctx.runQuery(internal.workspaceChatQueries.searchIssues, { ...reader, ...toolArgs }),
  });

  // ── Tool 6: Get Workspace Overview ─────────────────────────────────
  tools.getWorkspaceOverview = createTool({
    description:
      "Get a comprehensive overview of the workspace: teams with their open issues by status, projects, cycles, labels, member count, and connected repos. " +
      "Use this for broad questions about the workspace structure or to find team/project names.",
    inputSchema: z.object({}),
    execute: async () => {
      return overview;
    },
  });

  // ── Tool 7: Get Issue Details ──────────────────────────────────────
  tools.getIssueDetails = createTool({
    description:
      "Get full details for a specific issue by its identifier (e.g., 'DES-3', 'PROD-12'). " +
      "Returns description, comments, checklists, sub-issues, assignees, project, and milestone. " +
      "Use this when the user asks about a specific issue.",
    inputSchema: z.object({
      identifier: z
        .string()
        .describe("Issue identifier like 'DES-3' or 'PROD-12'"),
    }),
    execute: async (_ctx, toolArgs) => {
      const result = await ctx.runQuery(
        internal.workspaceChatQueries.getIssueByIdentifier,
        {
          ...reader,
          identifier: toolArgs.identifier,
        },
      );
      if (!result) {
        return { error: `Issue ${toolArgs.identifier} not found` };
      }
      return result;
    },
  });

  // ── Tool 8: Get Project Details ────────────────────────────────────
  tools.getProjectDetails = createTool({
    description:
      "Get detailed information about a specific project by name. " +
      "Returns milestones, issue breakdown by status/priority, lead, dates. " +
      "Use this when the user asks about a specific project.",
    inputSchema: z.object({
      projectName: z
        .string()
        .describe("The project name (case-insensitive)"),
    }),
    execute: async (_ctx, toolArgs) => {
      const result = await ctx.runQuery(
        internal.workspaceChatQueries.getProjectByName,
        {
          ...reader,
          projectName: toolArgs.projectName,
        },
      );
      if (!result) {
        return { error: `Project "${toolArgs.projectName}" not found` };
      }
      return result;
    },
  });

  await workspaceAgent.streamText(
    ctx,
    { threadId: args.threadId },
    {
      promptMessageId: args.promptMessageId,
      system: systemPrompt,
      tools,
    },
    { saveStreamDeltas: true },
  );
}
