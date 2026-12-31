import { ConvexError, v } from "convex/values";
import { query, mutation, internalMutation, internalAction, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { withWorkspaceAccess } from "./lib/auth";

const stepStatusValidator = v.union(
  v.literal("pending"),
  v.literal("running"),
  v.literal("passed"),
  v.literal("failed"),
  v.literal("skipped"),
);

// List test runs for an issue
export const listByIssue = query({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) return [];

    await withWorkspaceAccess(ctx, issue.workspaceId, { requireRole: "viewer" });

    const runs = await ctx.db
      .query("testRuns")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    // Fetch triggeredBy user info and resolve recording URLs
    const runsWithUser = await Promise.all(
      runs.map(async (run) => {
        const user = await ctx.db.get(run.triggeredBy);
        let recordingUrl: string | null = null;
        if (run.recordingStorageId) {
          recordingUrl = await ctx.storage.getUrl(run.recordingStorageId);
        }
        return {
          ...run,
          recordingUrl,
          triggeredByUser: user
            ? { name: user.name, avatarUrl: user.avatarUrl }
            : null,
        };
      }),
    );

    // Newest first
    runsWithUser.sort(
      (a, b) => (b._creationTime ?? 0) - (a._creationTime ?? 0),
    );

    return runsWithUser;
  },
});

// Get steps for a test run
export const getSteps = query({
  args: { testRunId: v.id("testRuns") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.testRunId);
    if (!run) return [];

    const { role } = await withWorkspaceAccess(ctx, run.workspaceId, { requireRole: "viewer" });

    const steps = await ctx.db
      .query("testRunSteps")
      .withIndex("by_test_run", (q) => q.eq("testRunId", args.testRunId))
      .collect();

    steps.sort((a, b) => a.stepIndex - b.stepIndex);

    // Resolve screenshot URLs
    const stepsWithUrls = await Promise.all(
      steps.map(async (step) => {
        let screenshotUrl: string | null = null;
        if (step.screenshotStorageId) {
          screenshotUrl = await ctx.storage.getUrl(step.screenshotStorageId);
        }
        let diffImageUrl: string | null = null;
        if (step.visualDiff?.diffImageStorageId) {
          diffImageUrl = await ctx.storage.getUrl(
            step.visualDiff.diffImageStorageId,
          );
        }
        // Both can repeat what the test typed, such as a test login: see environments.list.
        const typed = role === "viewer" ? { actions: undefined, errorMessage: undefined } : {};
        return { ...step, ...typed, screenshotUrl, diffImageUrl };
      }),
    );

    return stepsWithUrls;
  },
});

// Create a test run (called from frontend "Run Tests" button)
export const create = mutation({
  args: {
    issueId: v.id("issues"),
    environmentId: v.id("environments"),
    steps: v.array(
      v.object({
        checklistItemId: v.optional(v.string()),
        instruction: v.string(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const issue = await ctx.db.get(args.issueId);
    if (!issue) throw new ConvexError("Issue not found");

    const { user } = await withWorkspaceAccess(ctx, issue.workspaceId, {
      requireRole: "member",
    });

    const env = await ctx.db.get(args.environmentId);
    if (!env) throw new ConvexError("Environment not found");

    // Create the test run
    const testRunId = await ctx.db.insert("testRuns", {
      issueId: args.issueId,
      workspaceId: issue.workspaceId,
      environmentId: args.environmentId,
      environmentUrl: env.url,
      environmentName: env.name,
      status: "pending",
      triggeredBy: user._id,
      totalSteps: args.steps.length,
      passedSteps: 0,
      failedSteps: 0,
    });

    // Create step records
    for (let i = 0; i < args.steps.length; i++) {
      await ctx.db.insert("testRunSteps", {
        testRunId,
        checklistItemId: args.steps[i].checklistItemId,
        stepIndex: i,
        status: "pending",
        instruction: args.steps[i].instruction,
      });
    }

    // Dispatch Trigger.dev task
    await ctx.scheduler.runAfter(0, internal.testRuns.dispatchTestRun, {
      testRunId,
    });

    return testRunId;
  },
});

// Internal mutation: update run status (called by REST API from Trigger.dev runner)
export const updateRunStatus = internalMutation({
  args: {
    testRunId: v.id("testRuns"),
    status: v.union(
      v.literal("pending"),
      v.literal("running"),
      v.literal("passed"),
      v.literal("failed"),
      v.literal("errored"),
    ),
    startedAt: v.optional(v.number()),
    completedAt: v.optional(v.number()),
    passedSteps: v.optional(v.number()),
    failedSteps: v.optional(v.number()),
    recordingStorageId: v.optional(v.id("_storage")),
    summary: v.optional(v.string()),
    triggerTaskId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { testRunId, ...updates } = args;
    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }
    await ctx.db.patch(testRunId, patch);
  },
});

// Internal mutation: report a step result (called by REST API from Trigger.dev runner)
export const reportStepResult = internalMutation({
  args: {
    testRunId: v.id("testRuns"),
    stepIndex: v.number(),
    status: stepStatusValidator,
    actions: v.optional(
      v.array(v.object({ description: v.string(), timestamp: v.number() })),
    ),
    errorMessage: v.optional(v.string()),
    screenshotStorageId: v.optional(v.id("_storage")),
    durationMs: v.optional(v.number()),
    visualDiff: v.optional(
      v.object({
        score: v.number(),
        diffImageStorageId: v.id("_storage"),
        referenceImageStorageId: v.id("_storage"),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const { testRunId, stepIndex, ...updates } = args;

    // Find the step by testRunId + stepIndex
    const steps = await ctx.db
      .query("testRunSteps")
      .withIndex("by_test_run", (q) => q.eq("testRunId", testRunId))
      .collect();

    const step = steps.find((s) => s.stepIndex === stepIndex);
    if (!step) throw new ConvexError("Step not found");

    const patch: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) patch[key] = value;
    }

    await ctx.db.patch(step._id, patch);
  },
});

// Get recording URL
export const getRecordingUrl = query({
  args: { testRunId: v.id("testRuns") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.testRunId);
    if (!run) return null;

    await withWorkspaceAccess(ctx, run.workspaceId, { requireRole: "viewer" });

    if (!run.recordingStorageId) return null;
    return await ctx.storage.getUrl(run.recordingStorageId);
  },
});

// Generate upload URL (for runner to upload screenshots/recordings)
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

// Internal query: get run details (for dispatch action)
export const getRunInternal = internalQuery({
  args: { testRunId: v.id("testRuns") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.testRunId);
  },
});

// Internal query: get steps (for dispatch action)
export const getStepsInternal = internalQuery({
  args: { testRunId: v.id("testRuns") },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("testRunSteps")
      .withIndex("by_test_run", (q) => q.eq("testRunId", args.testRunId))
      .collect();
  },
});

// Internal query: get issue attachments (for reference images)
export const getIssueAttachments = internalQuery({
  args: { issueId: v.id("issues") },
  handler: async (ctx, args) => {
    const attachments = await ctx.db
      .query("attachments")
      .withIndex("by_issue", (q) => q.eq("issueId", args.issueId))
      .collect();

    return await Promise.all(
      attachments.map(async (a) => ({
        ...a,
        url: a.storageId ? await ctx.storage.getUrl(a.storageId) : a.url,
      })),
    );
  },
});

// Internal action: dispatch Trigger.dev task
export const dispatchTestRun = internalAction({
  args: {
    testRunId: v.id("testRuns"),
  },
  handler: async (ctx, args) => {
    const run = await ctx.runQuery(internal.testRuns.getRunInternal, {
      testRunId: args.testRunId,
    });
    if (!run) throw new Error("Test run not found");

    const env = await ctx.runQuery(internal.environments.getByIdInternal, {
      environmentId: run.environmentId,
    });
    if (!env) throw new Error("Environment not found");

    // Get checklist steps
    const steps = await ctx.runQuery(internal.testRuns.getStepsInternal, {
      testRunId: args.testRunId,
    });

    // Get reference images (attachments on the issue)
    const attachments = await ctx.runQuery(internal.testRuns.getIssueAttachments, {
      issueId: run.issueId,
    });
    const referenceImages = attachments
      .filter((a: any) => a.type === "image" && a.url)
      .map((a: any) => ({ name: a.name, url: a.url }));

    // Dispatch to Trigger.dev
    const TRIGGER_API_URL = process.env.TRIGGER_API_URL || "https://api.trigger.dev";
    const TRIGGER_SECRET_KEY = process.env.TRIGGER_SECRET_KEY;
    if (!TRIGGER_SECRET_KEY) throw new Error("TRIGGER_SECRET_KEY not set");

    const CONVEX_URL = process.env.CONVEX_SITE_URL;
    const CALLBACK_API_KEY = process.env.TEST_RUNNER_API_KEY;
    if (!CALLBACK_API_KEY) throw new Error("TEST_RUNNER_API_KEY not set");

    const response = await fetch(`${TRIGGER_API_URL}/api/v1/tasks/run-ui-tests/trigger`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TRIGGER_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        payload: {
          testRunId: args.testRunId,
          workspaceId: run.workspaceId,
          callbackBaseUrl: CONVEX_URL,
          callbackApiKey: CALLBACK_API_KEY,
          environmentUrl: env.url,
          environmentVariables: env.variables,
          steps: steps.map((s: any) => ({
            stepIndex: s.stepIndex,
            instruction: s.instruction,
            checklistItemId: s.checklistItemId,
          })),
          referenceImages,
        },
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Trigger.dev dispatch failed: ${response.status} ${text}`);
    }

    const result = await response.json();

    // Store the trigger task ID
    await ctx.runMutation(internal.testRuns.updateRunStatus, {
      testRunId: args.testRunId,
      status: "pending",
      triggerTaskId: result.id,
    });
  },
});
