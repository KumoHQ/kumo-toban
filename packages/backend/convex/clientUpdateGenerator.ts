"use node";

/**
 * AI-powered client update generation.
 *
 * Uses Claude Opus 5.5 (writerModel) to summarize project progress since the last update
 * into a client-friendly narrative.
 */

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { generateText } from "ai";
import { writerModel } from "./lib/llm";

export const generateUpdateAction = internalAction({
  args: {
    projectId: v.id("projects"),
    workspaceId: v.id("workspaces"),
    generatedById: v.id("users"),
  },
  handler: async (ctx, args) => {
    const now = Date.now();

    const project = await ctx.runQuery(
      internal.clientUpdates.getProjectData,
      {
        projectId: args.projectId,
        workspaceId: args.workspaceId,
      }
    );

    if (!project) throw new Error("Project not found");

    const lastUpdate = await ctx.runQuery(
      internal.clientUpdates.getLatestUpdate,
      { projectId: args.projectId }
    );

    const periodStart = lastUpdate?.periodEnd ?? project.createdAt;
    const periodEnd = now;

    const diffData = await ctx.runQuery(
      internal.clientUpdates.getDiffData,
      {
        projectId: args.projectId,
        workspaceId: args.workspaceId,
        since: periodStart,
      }
    );

    const totalChanges =
      diffData.completed.length +
      diffData.created.length +
      diffData.statusChanges.length +
      diffData.blockers.length;

    if (totalChanges < 2) {
      await ctx.runMutation(internal.clientUpdates.saveUpdate, {
        projectId: args.projectId,
        workspaceId: args.workspaceId,
        generatedById: args.generatedById,
        content:
          "No significant updates since the last report. The team continues working on the current tasks.",
        periodStart,
        periodEnd,
        issueStats: {
          completed: diffData.completed.length,
          created: diffData.created.length,
          inProgress: diffData.inProgress.length,
          blockers: diffData.blockers.length,
        },
      });
      return;
    }

    const prompt = buildPrompt(project, diffData, periodStart, periodEnd);

    const { text } = await generateText({
      model: writerModel,
      prompt,
    });

    await ctx.runMutation(internal.clientUpdates.saveUpdate, {
      projectId: args.projectId,
      workspaceId: args.workspaceId,
      generatedById: args.generatedById,
      content: text,
      periodStart,
      periodEnd,
      issueStats: {
        completed: diffData.completed.length,
        created: diffData.created.length,
        inProgress: diffData.inProgress.length,
        blockers: diffData.blockers.length,
      },
    });
  },
});

// ─── Prompt Builder ──────────────────────────────────────────────────────────

function buildPrompt(
  project: {
    name: string;
    status: string;
    totalIssues: number;
    completedIssues: number;
  },
  diffData: {
    completed: { identifier: string; title: string; type?: string }[];
    created: { identifier: string; title: string; priority: string }[];
    statusChanges: {
      identifier: string;
      title: string;
      from: string;
      to: string;
    }[];
    inProgress: { identifier: string; title: string }[];
    blockers: { identifier: string; title: string; priority: string }[];
  },
  periodStart: number,
  periodEnd: number
): string {
  const startDate = new Date(periodStart).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const endDate = new Date(periodEnd).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const progress =
    project.totalIssues > 0
      ? Math.round((project.completedIssues / project.totalIssues) * 100)
      : 0;

  let completedSection = "";
  if (diffData.completed.length > 0) {
    completedSection =
      "\n\nCompleted items:\n" +
      diffData.completed
        .map((i) => `- ${i.identifier}: ${i.title} (${i.type ?? "task"})`)
        .join("\n");
  }

  let createdSection = "";
  if (diffData.created.length > 0) {
    createdSection =
      "\n\nNewly created items:\n" +
      diffData.created
        .map(
          (i) => `- ${i.identifier}: ${i.title} (${i.priority} priority)`
        )
        .join("\n");
  }

  let statusSection = "";
  if (diffData.statusChanges.length > 0) {
    statusSection =
      "\n\nStatus changes:\n" +
      diffData.statusChanges
        .map(
          (i) =>
            `- ${i.identifier}: ${i.title} (${i.from} → ${i.to})`
        )
        .join("\n");
  }

  let inProgressSection = "";
  if (diffData.inProgress.length > 0) {
    inProgressSection =
      "\n\nCurrently in progress:\n" +
      diffData.inProgress
        .map((i) => `- ${i.identifier}: ${i.title}`)
        .join("\n");
  }

  let blockerSection = "";
  if (diffData.blockers.length > 0) {
    blockerSection =
      "\n\nPotential blockers (high priority, no recent movement):\n" +
      diffData.blockers
        .map((i) => `- ${i.identifier}: ${i.title} (${i.priority})`)
        .join("\n");
  }

  return `You are a professional project manager writing a concise client update email for the "${project.name}" project.

Period: ${startDate} to ${endDate}
Project status: ${project.status.replace("_", " ")}
Overall progress: ${progress}% (${project.completedIssues}/${project.totalIssues} items complete)
${completedSection}${createdSection}${statusSection}${inProgressSection}${blockerSection}

Write a professional, concise update in markdown with these sections:

## Completed
What got done this period. Use clear, client-friendly language (no internal jargon or issue IDs).

## In Progress
What's currently being worked on.

## Coming Up
What's planned next based on the remaining work.

## Blockers
Only include this section if there are actual blockers. Otherwise omit it entirely.

Rules:
- Use a professional, confident tone
- Keep it concise — each section should have 2-5 bullet points max
- Do NOT include internal issue identifiers (like DES-1, ENG-5) — use plain language descriptions
- Do NOT include technical implementation details — focus on outcomes and features
- Do NOT use emojis
- If progress is strong, mention it positively. If there are blockers, frame them constructively.
- The total update should be 150-300 words`;
}
