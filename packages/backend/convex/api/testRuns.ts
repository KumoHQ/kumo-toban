import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  ApiError,
  jsonResponse,
  withErrorHandling,
} from "./helpers";

/**
 * Authenticate the test runner using a simple shared secret.
 * The Trigger.dev runner sends TEST_RUNNER_API_KEY as a Bearer token,
 * and we compare it against the same env var on the Convex side.
 */
function authenticateTestRunner(request: Request): void {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    throw new ApiError("UNAUTHORIZED", "Missing Authorization header", 401);
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") {
    throw new ApiError("UNAUTHORIZED", "Authorization header must use Bearer scheme", 401);
  }

  const token = parts[1];
  const expected = process.env.TEST_RUNNER_API_KEY;
  if (!expected) {
    throw new ApiError("INTERNAL_ERROR", "TEST_RUNNER_API_KEY not configured on server", 500);
  }

  if (token !== expected) {
    throw new ApiError("UNAUTHORIZED", "Invalid test runner API key", 401);
  }
}

// PATCH /api/v1/workspaces/{wid}/test-runs/{rid}
export async function updateTestRun(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    authenticateTestRunner(request);

    const url = new URL(request.url);
    const pathParts = url.pathname.split("/").filter(Boolean);
    const testRunId = pathParts[5] as Id<"testRuns">;

    const body = (await request.json()) as Record<string, any>;

    await ctx.runMutation(internal.testRuns.updateRunStatus, {
      testRunId,
      status: body.status,
      startedAt: body.startedAt,
      completedAt: body.completedAt,
      passedSteps: body.passedSteps,
      failedSteps: body.failedSteps,
      recordingStorageId: body.recordingStorageId,
      summary: body.summary,
      triggerTaskId: body.triggerTaskId,
    });

    return jsonResponse({ success: true });
  });
}

// POST /api/v1/workspaces/{wid}/test-runs/{rid}/steps
export async function reportTestRunStep(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    authenticateTestRunner(request);

    const url = new URL(request.url);
    const pathParts = url.pathname.split("/").filter(Boolean);
    const testRunId = pathParts[5] as Id<"testRuns">;

    const body = (await request.json()) as Record<string, any>;

    await ctx.runMutation(internal.testRuns.reportStepResult, {
      testRunId,
      stepIndex: body.stepIndex,
      status: body.status,
      actions: body.actions,
      errorMessage: body.errorMessage,
      screenshotStorageId: body.screenshotStorageId,
      durationMs: body.durationMs,
      visualDiff: body.visualDiff,
    });

    return jsonResponse({ success: true });
  });
}

// POST /api/v1/workspaces/{wid}/storage/upload-url
export async function getUploadUrl(ctx: ActionCtx, request: Request): Promise<Response> {
  return withErrorHandling(async () => {
    authenticateTestRunner(request);

    const uploadUrl = await ctx.storage.generateUploadUrl();

    return jsonResponse({ uploadUrl });
  });
}
